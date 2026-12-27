//! The phone surface of the shared suite: the Crux core with the common shell and fake desktop.

mod common;
use common::*;
use pi_client_core::client_core_suite;
use pi_client_core::testing::{Reply, Request, RequestKind, Surface};
use pi_remote_core::*;
use pi_remote_protocol::*;
use std::collections::HashMap;

struct Phone {
    shell: Shell,
    desktop: FakeDesktop,
    seq: u32,
    open: Option<String>,
    host: HashMap<String, Vec<String>>,
    requests: Vec<Request>,
    next_request: u64,
    commands: HashMap<u64, String>,
    opening: Option<String>,
}

fn phone() -> Phone {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(
        &mut desktop,
        &snapshot(1, vec![project("P", "P")], Phone::threads(), None),
    );
    Phone {
        shell,
        desktop,
        seq: 1,
        open: None,
        host: HashMap::new(),
        requests: Vec::new(),
        next_request: 0,
        commands: HashMap::new(),
        opening: None,
    }
}

fn entries(rows: &[String], from: usize) -> Vec<TranscriptEntry> {
    rows.iter()
        .enumerate()
        .skip(from)
        .map(|(i, text)| entry(u32::try_from(i).unwrap(), EntryKind::Assistant, text, false))
        .collect()
}

fn strings(rows: &[&str]) -> Vec<String> {
    rows.iter().map(|r| (*r).to_owned()).collect()
}

impl Phone {
    fn threads() -> Vec<ThreadSummary> {
        (1..=12)
            .map(|n| {
                thread(
                    &format!("t{n}"),
                    "P",
                    &format!("Thread {n}"),
                    ThreadStatus::Idle,
                )
            })
            .collect()
    }

    fn request(&mut self, kind: RequestKind, thread: &str, text: Option<String>) -> u64 {
        self.next_request += 1;
        self.requests.push(Request {
            id: self.next_request,
            kind,
            thread: thread.to_owned(),
            text,
        });
        self.next_request
    }

    /// Turns what the phone sent since the last read into requests.
    fn collect(&mut self) {
        for message in self.desktop.read(&self.shell) {
            match message {
                Message::Subscribe {
                    thread: Some(thread),
                } => {
                    let kind = if self.opening.take().as_deref() == Some(thread.as_str()) {
                        RequestKind::Open
                    } else {
                        RequestKind::FullTranscript
                    };
                    self.request(kind, &thread, None);
                }
                Message::PageRequest { thread, .. } => {
                    self.request(RequestKind::OlderPage, &thread, None);
                }
                Message::Command {
                    id,
                    thread,
                    action: ThreadAction::Send { text, .. },
                } => {
                    let request = self.request(RequestKind::Send, &thread, Some(text));
                    self.commands.insert(request, id);
                }
                _ => {}
            }
        }
    }

    fn publish(&mut self, thread: &str) {
        self.seq += 1;
        let rows = self.host.get(thread).cloned().unwrap_or_default();
        let message = snapshot(
            self.seq,
            vec![project("P", "P")],
            Self::threads(),
            Some(page(thread, 0, entries(&rows, 0))),
        );
        self.shell.deliver(&mut self.desktop, &message);
    }
}

impl Surface for Phone {
    fn open(&mut self, thread: &str) {
        self.open = Some(thread.to_owned());
        self.opening = Some(thread.to_owned());
        self.shell.send(Event::OpenThread {
            thread: thread.to_owned(),
        });
        self.collect();
    }

    fn host_rows(&mut self, thread: &str, rows: &[&str]) {
        self.host.insert(thread.to_owned(), strings(rows));
        self.publish(thread);
    }

    fn host_store(&mut self, thread: &str, rows: &[&str], _draft: &str) {
        self.host.insert(thread.to_owned(), strings(rows));
    }

    fn loading(&self) -> bool {
        self.shell.view().thread.is_some_and(|t| t.loading)
    }

    fn composer_text(&self) -> String {
        self.shell
            .view()
            .thread
            .map(|t| t.composer.draft)
            .unwrap_or_default()
    }

    fn host_update(&mut self, thread: &str, from: usize, rows: &[&str]) {
        let truth = self.host.entry(thread.to_owned()).or_default();
        truth.truncate(from);
        truth.extend(strings(rows));
        let all = truth.clone();
        let mut update = change(self.seq + 1, self.seq);
        update.transcript = Some(page(
            thread,
            u32::try_from(from).unwrap(),
            entries(&all, from),
        ));
        self.seq += 1;
        self.shell
            .deliver(&mut self.desktop, &Message::StateChange(update));
    }

    fn host_misfit_update(&mut self, thread: &str) {
        let truth = self.host.entry(thread.to_owned()).or_default();
        truth.push("late".to_owned());
        let all = truth.clone();
        let mut update = change(self.seq + 8, self.seq + 7);
        update.transcript = Some(page(
            thread,
            u32::try_from(all.len() - 1).unwrap(),
            entries(&all, all.len() - 1),
        ));
        self.shell
            .deliver(&mut self.desktop, &Message::StateChange(update));
        self.collect();
    }

    fn shown_rows(&self) -> Vec<String> {
        self.shell
            .view()
            .thread
            .map(|t| t.entries.into_iter().map(|e| e.text).collect())
            .unwrap_or_default()
    }

    fn type_text(&mut self, text: &str) {
        self.shell.send(Event::EditDraft {
            thread: self.open.clone().expect("a thread is open"),
            text: text.to_owned(),
        });
    }

    fn submit(&mut self) {
        let open = self.open.clone().expect("a thread is open");
        let text = self
            .shell
            .view()
            .drafts
            .into_iter()
            .find(|d| d.thread == open)
            .map(|d| d.text)
            .expect("the core holds the draft");
        self.shell.send(Event::Send { text });
        self.collect();
    }

    fn pending(&self) -> bool {
        self.shell.view().thread.is_some_and(|t| t.composer.pending)
    }

    fn take_requests(&mut self) -> Vec<Request> {
        std::mem::take(&mut self.requests)
    }

    fn reply(&mut self, reply: Reply) {
        let (request, ok, error) = match reply {
            Reply::Answer(request) => (request, true, None),
            Reply::Failure(request, text) => (request, false, Some(text)),
        };
        if matches!(
            request.kind,
            RequestKind::FullTranscript | RequestKind::Open
        ) {
            self.publish(&request.thread);
            return;
        }
        let id = self.commands[&request.id].clone();
        self.shell.deliver(
            &mut self.desktop,
            &Message::CommandResult {
                id,
                ok,
                error,
                thread: None,
                run: None,
            },
        );
    }

    fn assert_failed_send(&self, _text: &str, error: &str) {
        let shown = self.shell.view().thread.and_then(|t| t.composer.error);
        assert_eq!(shown.as_deref(), Some(error));
    }
}

client_core_suite!(phone);
