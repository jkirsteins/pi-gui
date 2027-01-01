//! The phone surface of the shared suite: the Crux core with the common shell and fake desktop.

mod common;
use common::*;
use pi_client_core::client_core_suite;
use pi_client_core::testing::{
    CardRow, HostQueued, ListRow, ListThread, Listed, QueueRow, Reply, Request, RequestKind, Shows,
    Surface,
};
use pi_client_core::thread_marks::Mark;
use pi_client_core::viewport::JumpButton;
use pi_remote_core::*;
use pi_remote_protocol::*;
use std::collections::HashMap;

const HEIGHT: u32 = 800;
const CONTENT: u32 = 2000;

struct Phone {
    shell: Shell,
    desktop: FakeDesktop,
    seq: u32,
    open: Option<String>,
    host: HashMap<String, Vec<String>>,
    requests: Vec<Request>,
    next_request: u64,
    commands: HashMap<u64, String>,
    sent: String,
    listed: Listed,
    opening: Option<String>,
    content: u32,
    at: (u32, u32),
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
        sent: String::new(),
        listed: Listed::Nowhere,
        opening: None,
        content: CONTENT,
        at: (CONTENT - HEIGHT, CONTENT),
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

    fn show(&mut self, threads: &[ListThread]) {
        let summaries = threads
            .iter()
            .map(|t| {
                let status = match (t.running, t.failed) {
                    (true, _) => ThreadStatus::Running,
                    (false, true) => ThreadStatus::Failed,
                    (false, false) => ThreadStatus::Idle,
                };
                let mut summary = thread(t.id, "P", t.id, status);
                summary.needs_you = t.needs_you;
                summary.stage = match (t.done, t.ready) {
                    (true, _) => Some("Done".to_owned()),
                    (false, true) => Some("ready".to_owned()),
                    (false, false) => None,
                };
                summary.task_lead = t.lead.map(str::to_owned);
                // The desktop sends a lead with what runs under it.
                summary.rolled_up_running =
                    threads.iter().any(|m| m.lead == Some(t.id) && m.running);
                summary
            })
            .collect();
        self.seq += 1;
        self.shell.deliver(
            &mut self.desktop,
            &snapshot(self.seq, vec![project("P", "P")], summaries, None),
        );
    }

    fn request(&mut self, kind: RequestKind, thread: &str, text: Option<String>) -> u64 {
        self.next_request += 1;
        self.requests.push(Request {
            id: self.next_request,
            kind,
            thread: thread.to_owned(),
            text,
            card: None,
        });
        self.next_request
    }

    fn command_request(
        &mut self,
        kind: RequestKind,
        thread: &str,
        text: Option<String>,
        id: String,
    ) {
        let request = self.request(kind, thread, text);
        self.commands.insert(request, id);
    }

    fn update(&mut self, change_of: impl FnOnce(&mut StateChange)) {
        let mut update = change(self.seq + 1, self.seq);
        self.seq += 1;
        change_of(&mut update);
        self.shell
            .deliver(&mut self.desktop, &Message::StateChange(update));
        self.collect();
    }

    fn queued_id(&self, text: &str) -> String {
        self.shell
            .view()
            .thread
            .and_then(|t| t.queue.into_iter().find(|q| q.text == text))
            .unwrap_or_else(|| panic!("no queued row {text:?}"))
            .id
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
                    action: ThreadAction::Send { text, .. } | ThreadAction::Queue { text, .. },
                } => {
                    let request = self.request(RequestKind::Send, &thread, Some(text));
                    self.sent.clone_from(&id);
                    self.commands.insert(request, id);
                }
                Message::Command {
                    id,
                    thread,
                    action: ThreadAction::SetThinkingLevel { level },
                } => {
                    let request = self.request(RequestKind::Pick, &thread, Some(level));
                    self.commands.insert(request, id);
                }
                Message::Command {
                    id,
                    thread,
                    action: ThreadAction::Archive,
                } => {
                    let request = self.request(RequestKind::Archive, &thread, None);
                    self.commands.insert(request, id);
                }
                Message::Command {
                    id,
                    thread,
                    action: ThreadAction::Stop,
                } => {
                    let request = self.request(RequestKind::Stop, &thread, None);
                    self.commands.insert(request, id);
                }
                Message::ProjectCommand {
                    id,
                    action: ProjectAction::Rename { name },
                    ..
                } => {
                    let request = self.request(RequestKind::Rename, "", Some(name));
                    self.commands.insert(request, id);
                }
                Message::Command {
                    id,
                    thread,
                    action: ThreadAction::SteerQueued { .. },
                } => self.command_request(RequestKind::Steer, &thread, None, id),
                Message::Command {
                    id,
                    thread,
                    action: ThreadAction::RemoveQueued { .. },
                } => self.command_request(RequestKind::Delete, &thread, None, id),
                Message::Command {
                    id,
                    thread,
                    action: ThreadAction::EditQueued { text, .. },
                } => self.command_request(RequestKind::QueuedEdit, &thread, Some(text), id),
                Message::Command {
                    id,
                    thread,
                    action: ThreadAction::Answer { card, text, .. },
                } => {
                    let request = self.request(RequestKind::CardAnswer, &thread, text);
                    self.requests.last_mut().expect("just made").card = Some(card);
                    self.commands.insert(request, id);
                }
                _ => {}
            }
        }
    }

    fn scroll(&self) -> TranscriptScrollView {
        self.shell.view().thread.expect("a thread is open").scroll
    }

    fn geometry(&mut self, top: u32, bottom: u32, content: u32) {
        self.shell.send(Event::TranscriptGeometry {
            top,
            bottom,
            content,
        });
    }

    fn phase(&mut self, phase: ScrollPhaseView) {
        self.shell.send(Event::TranscriptPhase { phase });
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

impl Phone {
    fn failed_id(&self, text: &str) -> Option<String> {
        self.shell
            .view()
            .thread?
            .failed
            .into_iter()
            .find(|m| m.text == text)
            .map(|m| m.id)
    }
}

impl Surface for Phone {
    fn open_running(&mut self, thread: &str) {
        self.open(thread);
        self.set_running(thread, true);
    }

    fn set_running(&mut self, thread: &str, running: bool) {
        let mut update = change(self.seq + 1, self.seq);
        self.seq += 1;
        let mut summary = Self::threads()
            .into_iter()
            .find(|t| t.id == thread)
            .expect("a listed thread");
        if running {
            summary.status = ThreadStatus::Running;
        }
        update.threads = vec![summary];
        self.shell
            .deliver(&mut self.desktop, &Message::StateChange(update));
    }

    fn press_stop(&mut self) {
        self.shell.send(Event::Stop);
        self.collect();
    }

    fn stopping(&self) -> bool {
        self.shell
            .view()
            .thread
            .is_some_and(|t| t.composer.stopping)
    }

    fn stop_offered(&self) -> bool {
        self.shell
            .view()
            .thread
            .is_some_and(|t| t.composer.can_stop)
    }

    fn pass(&mut self, ms: u64) {
        self.shell.advance(ms);
    }

    fn open(&mut self, thread: &str) {
        self.open = Some(thread.to_owned());
        self.opening = Some(thread.to_owned());
        self.shell.send(Event::OpenThread {
            thread: thread.to_owned(),
        });
        self.collect();
        self.content = CONTENT;
        self.at = (CONTENT - HEIGHT, CONTENT);
        self.geometry(CONTENT - HEIGHT, CONTENT, CONTENT);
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
            .map(|t| drawn_rows(&t).into_iter().map(|r| r.1).collect())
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
        // With a card shown the button is Send, which answers it.
        let queues = self
            .shell
            .view()
            .thread
            .is_some_and(|t| t.composer.running && t.card.is_none());
        self.shell.send(if queues {
            Event::Queue { text }
        } else {
            Event::Send { text }
        });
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

    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "the suite passes small whole distances"
    )]
    fn view_at(&mut self, remaining: f64, following: bool) {
        let remaining = remaining as u32;
        if following {
            self.geometry(self.content - HEIGHT, self.content, self.content);
            self.content += remaining;
            self.geometry(
                self.content - remaining - HEIGHT,
                self.content - remaining,
                self.content,
            );
        } else {
            self.phase(ScrollPhaseView::Interacting);
            let bottom = self.content - remaining;
            self.geometry(bottom - HEIGHT, bottom, self.content);
            self.phase(ScrollPhaseView::Idle);
        }
        self.at = (self.content - remaining - HEIGHT, self.content - remaining);
    }

    fn jump_button(&mut self) -> JumpButton {
        match self.scroll().button {
            JumpButtonView::Hidden => JumpButton::Hidden,
            JumpButtonView::Latest => JumpButton::Latest,
            JumpButtonView::NewActivity => JumpButton::NewActivity,
        }
    }

    // Probes with a size change in idle phase: only a following view asks to go to the bottom.
    fn follows(&mut self) -> bool {
        let before = self.to_bottom_requests();
        self.content += 1;
        self.geometry(self.at.0, self.at.1, self.content);
        self.to_bottom_requests() > before
    }

    fn to_bottom_requests(&self) -> u32 {
        self.scroll().to_bottom
    }

    fn list_rows(&mut self, threads: &[ListThread]) -> Vec<ListRow> {
        self.show(threads);
        self.shell.view().projects[0]
            .threads
            .iter()
            .map(|row| {
                let (mark, rolled_up) = match row.indicator {
                    ThreadIndicatorView::Waiting => (Mark::Waiting, false),
                    ThreadIndicatorView::Running => (Mark::Running, false),
                    ThreadIndicatorView::RunningRolledUp => (Mark::Running, true),
                    ThreadIndicatorView::Ready => (Mark::Ready, false),
                    ThreadIndicatorView::CiWaiting => (Mark::Ci, false),
                    ThreadIndicatorView::CiWaitingRolledUp => (Mark::Ci, true),
                    ThreadIndicatorView::Sleeping => (Mark::Sleeping, false),
                    ThreadIndicatorView::SleepingRolledUp => (Mark::Sleeping, true),
                    ThreadIndicatorView::Failed => (Mark::Failed, false),
                    ThreadIndicatorView::Pausing => (Mark::Pausing, false),
                    ThreadIndicatorView::Paused | ThreadIndicatorView::Resuming => {
                        (Mark::UserPaused, false)
                    }
                    ThreadIndicatorView::PausedDisk => (Mark::Paused, false),
                    ThreadIndicatorView::None => (Mark::None, false),
                };
                ListRow {
                    id: row.id.clone(),
                    mark,
                    rolled_up,
                }
            })
            .collect()
    }

    fn list_active(&mut self, threads: &[ListThread]) -> u32 {
        self.show(threads);
        self.shell.send(Event::ToggleProject {
            project: "P".to_owned(),
        });
        self.shell.view().projects[0].active
    }

    fn open_at_level(&mut self, thread: &str, level: &str) {
        self.open(thread);
        let mut update = change(self.seq + 1, self.seq);
        self.seq += 1;
        let mut summary = Self::threads()
            .into_iter()
            .find(|t| t.id == thread)
            .expect("a listed thread");
        summary.thinking_level = Some(level.to_owned());
        update.threads = vec![summary];
        self.shell
            .deliver(&mut self.desktop, &Message::StateChange(update));
        self.shell.deliver(
            &mut self.desktop,
            &Message::ThreadModelOptions {
                thread: thread.to_owned(),
                models: Vec::new(),
                thinking_levels: strings(&["low", "medium", "high"]),
            },
        );
    }

    fn pick_level(&mut self, level: &str) {
        self.shell.send(Event::PickThreadThinking {
            level: level.to_owned(),
        });
        self.collect();
    }

    fn shown_level(&self) -> String {
        self.shell
            .view()
            .thread
            .and_then(|t| t.composer.thinking_level)
            .unwrap_or_default()
    }

    fn shows(&mut self, text: &str) -> Vec<Shows> {
        let Some(thread) = self.shell.view().thread else {
            return Vec::new();
        };
        let mut shows: Vec<Shows> = drawn_rows(&thread)
            .into_iter()
            .filter(|row| row.1 == text)
            .map(|_| Shows::Transcript)
            .collect();
        shows.extend(
            thread
                .queue
                .iter()
                .filter(|q| q.text == text)
                .map(|_| Shows::Queued),
        );
        shows.extend(
            thread
                .failed
                .into_iter()
                .filter(|m| m.text == text)
                .map(|m| Shows::Failed(m.reason)),
        );
        shows.extend(thread.waiting.iter().filter(|m| m.text == text).map(|m| {
            assert_eq!(m.label, "Sending");
            Shows::Sending
        }));
        shows
    }

    fn host_lists_sent(&mut self, listed: Listed) {
        // The desktop sends the queue and the transcript together, so the phone gets no such state.
        if listed == Listed::Taken {
            return;
        }
        let thread = self.open.clone().expect("a thread is open");
        let base = self.host.get(&thread).cloned().unwrap_or_default();
        let from = u32::try_from(base.len()).unwrap();
        let mut update = change(self.seq + 1, self.seq);
        self.seq += 1;
        let mut rows = entries(&base, base.len());
        if listed == Listed::Transcript {
            let mut row = entry(from, EntryKind::User, "hello", false);
            row.message_id = Some(self.sent.clone());
            rows.push(row);
        }
        if listed == Listed::Transcript || self.listed == Listed::Transcript {
            update.transcript = Some(page(&thread, from, rows));
        }
        if listed == Listed::Queue || self.listed == Listed::Queue {
            update.queue = Some(if listed == Listed::Queue {
                vec![QueuedMessage {
                    id: self.sent.clone(),
                    text: "hello".to_owned(),
                    attachments: 0,
                    can_steer: false,
                    can_edit: false,
                    steering: false,
                }]
            } else {
                Vec::new()
            });
        }
        self.listed = listed;
        self.shell
            .deliver(&mut self.desktop, &Message::StateChange(update));
    }

    fn sent_id(&self) -> String {
        self.sent.clone()
    }

    fn press_retry(&mut self, text: &str) {
        if let Some(id) = self.failed_id(text) {
            self.shell.send(Event::RetryFailed { id });
        }
        self.collect();
    }

    fn press_edit(&mut self, text: &str) {
        let id = self.failed_id(text).expect("a failed row");
        self.shell.send(Event::EditFailed { id });
        self.collect();
    }

    fn listed(&mut self) -> Vec<String> {
        let mut ids: Vec<String> = self.shell.view().projects[0]
            .threads
            .iter()
            .map(|row| row.id.clone())
            .collect();
        ids.sort();
        ids
    }

    fn press_archive(&mut self, thread: &str) -> Option<String> {
        self.shell.send(Event::ArchiveThread {
            thread: thread.to_owned(),
        });
        self.collect();
        self.shell.view().confirm.map(|confirm| confirm.title)
    }

    fn rename_project(&mut self, typed: &str) {
        self.shell.send(Event::RenameProject {
            project: "P".to_owned(),
            name: typed.to_owned(),
        });
        self.collect();
    }

    fn offers_stop(&mut self, threads: &[ListThread], thread: &str) -> bool {
        self.show(threads);
        self.shell.send(Event::OpenThread {
            thread: thread.to_owned(),
        });
        self.shell
            .view()
            .thread
            .is_some_and(|t| t.composer.can_stop)
    }

    fn host_queue(&mut self, queue: &[HostQueued]) {
        let queue = queue
            .iter()
            .map(|q| QueuedMessage {
                id: q.id.to_owned(),
                text: q.text.to_owned(),
                attachments: q.attachments,
                can_steer: !q.steering,
                can_edit: !q.steering,
                steering: q.steering,
            })
            .collect();
        self.update(|update| update.queue = Some(queue));
    }

    fn queue_rows(&mut self) -> Vec<QueueRow> {
        let thread = self.shell.view().thread.expect("a thread is open");
        thread
            .queue
            .into_iter()
            .map(|q| QueueRow {
                text: q.text,
                attachments: q.attachments,
                steering: q.steering,
                error: q.error,
                actions: q.can_steer || q.can_edit || q.can_delete,
            })
            .collect()
    }

    fn press_steer(&mut self, text: &str) {
        let message = self.queued_id(text);
        self.shell.send(Event::SteerQueued { message });
        self.collect();
    }

    fn press_delete(&mut self, text: &str) {
        let message = self.queued_id(text);
        self.shell.send(Event::RemoveQueued { message });
        self.collect();
    }

    fn press_edit_queued(&mut self, text: &str) {
        let message = self.queued_id(text);
        let draft = self.composer_text();
        self.shell.send(Event::EditQueued { message, draft });
        self.collect();
    }

    fn host_cards(&mut self, cards: &[&str]) {
        let thread = self.open.clone().expect("a thread is open");
        let cards = cards
            .iter()
            .map(|id| Card {
                id: (*id).to_owned(),
                thread: thread.clone(),
                subtask: None,
                from: None,
                heading: format!("Question {id}"),
                options: strings(&["Yes", "No"]),
                close: CardClose::Dismiss,
            })
            .collect();
        self.update(|update| update.cards = Some(cards));
    }

    fn shown_card(&mut self) -> Option<CardRow> {
        self.shell.view().thread?.card.map(|card| CardRow {
            id: card.id,
            ticked: card.ticked,
        })
    }

    fn tick(&mut self, option: u32) {
        self.shell.send(Event::TickOption { index: option });
    }

    fn answer_error(&mut self) -> Option<String> {
        self.shell.view().thread?.composer.error
    }

    fn host_lists_answer(&mut self, request: &Request) {
        let thread = self.open.clone().expect("a thread is open");
        let from = self.host.get(&thread).map_or(0, Vec::len);
        let from = u32::try_from(from).unwrap();
        let text = request.text.clone().expect("an answer with text");
        let mut row = entry(from, EntryKind::User, &text, false);
        row.message_id = Some(self.commands[&request.id].clone());
        self.host.entry(thread.clone()).or_default().push(text);
        let page = page(&thread, from, vec![row]);
        self.update(|update| update.transcript = Some(page));
    }
}

client_core_suite!(phone);
