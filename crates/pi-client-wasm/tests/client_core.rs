//! The window surface of the shared suite: `DesktopClient` driven the way the window's facade drives it.

use pi_client_core::client_core_suite;
use pi_client_core::testing::{ListRow, ListThread, Reply, Request, RequestKind, Surface};
use pi_client_core::thread_marks::{Facts, Mark};
use pi_client_core::viewport::JumpButton;
use pi_client_wasm::{
    DesktopClient, DesktopEffect, PayloadDecision, Shown, archive_asks, build_thread_list,
    can_stop, change_of, edit, folder_activity, mark_facts, name_changes, patch_tokens, question,
    thread_mark,
};
use serde_json::{Value, json};
use std::collections::HashMap;

const WORKSPACE: &str = "ws";

struct Window {
    client: DesktopClient<Vec<String>, String>,
    open: Option<String>,
    record: Vec<String>,
    record_thread: Option<String>,
    drafts: HashMap<String, String>,
    nonce: u32,
    host: HashMap<String, Vec<String>>,
    requests: Vec<Request>,
    next_request: u64,
    sends: HashMap<u64, u32>,
    following: bool,
    remaining: f64,
    jumps: u32,
    level: String,
    picks: HashMap<u64, u32>,
    threads: Vec<ListThread>,
    /// The archives not answered yet, by request: the thread and the change the window shows.
    archiving: HashMap<u64, (String, Value)>,
    asked: Option<String>,
    running: bool,
    stops: HashMap<u64, u32>,
    now: u64,
    stop_timers: Vec<(u64, u32)>,
}

fn window() -> Window {
    Window {
        client: DesktopClient::new(),
        open: None,
        record: Vec::new(),
        record_thread: None,
        drafts: HashMap::new(),
        nonce: 1,
        host: HashMap::new(),
        requests: Vec::new(),
        next_request: 0,
        sends: HashMap::new(),
        following: true,
        remaining: 0.0,
        jumps: 0,
        level: String::new(),
        picks: HashMap::new(),
        threads: Vec::new(),
        archiving: HashMap::new(),
        asked: None,
        running: false,
        stops: HashMap::new(),
        now: 0,
        stop_timers: Vec::new(),
    }
}

fn facts(t: &ListThread) -> u32 {
    Facts::default()
        .with(Facts::QUESTION, t.needs_you)
        .with(Facts::RUNNING, t.running)
        .with(Facts::READY, t.ready)
        .with(Facts::FAILED, t.failed)
        .0
}

/// The top rows of the list the window's facade would build for these threads.
fn list(threads: &[ListThread]) -> Vec<ListRow> {
    let reference = |id: &str| json!([WORKSPACE, id]);
    let input = json!({
        "workspaces": [{
            "id": WORKSPACE,
            "task": true,
            "primary": true,
            "sessions": threads.iter().map(|t| json!({ "id": t.id })).collect::<Vec<_>>(),
        }],
        "links": threads
            .iter()
            .filter_map(|t| Some(json!({
                "parent": reference(t.lead?),
                "child": reference(t.id),
            })))
            .collect::<Vec<_>>(),
        "workspaceOrder": [WORKSPACE],
        "days": [0, 0, 0],
    });
    let answer: Value =
        serde_json::from_str(&build_thread_list(&input.to_string()).unwrap()).unwrap();
    let place = |value: &Value| usize::try_from(value.as_u64().unwrap()).unwrap();
    let thread_at = |entry: usize| &threads[place(&answer["entries"][entry]["session"])];
    answer["groups"][0]["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| {
            let entry = place(&row[1]);
            let under = answer["entries"][entry]["children"]
                .as_array()
                .unwrap()
                .iter()
                .fold(0, |bits, child| {
                    bits | mark_facts(facts(thread_at(place(child))))
                });
            let found = thread_mark(facts(thread_at(entry)), under);
            ListRow {
                id: thread_at(entry).id.to_owned(),
                mark: Mark::ALL[usize::try_from(found & 255).unwrap()],
                rolled_up: found >= 256,
            }
        })
        .collect()
}

fn strings(rows: &[&str]) -> Vec<String> {
    rows.iter().map(|r| (*r).to_owned()).collect()
}

impl Window {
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

    fn push_record(&mut self, thread: &str) {
        let rows = self.host.get(thread).cloned().unwrap_or_default();
        let decision = self.client.transcript_payload(false, true, false);
        assert_eq!(decision, PayloadDecision::Apply);
        self.client
            .remember_transcript(Some(WORKSPACE), Some(thread), rows.clone());
        self.record = rows;
        self.record_thread = Some(thread.to_owned());
    }

    fn push_patch(
        &mut self,
        thread: &str,
        base: usize,
        start: usize,
        delete: usize,
        rows: &[String],
    ) {
        let count = |n: usize| u32::try_from(n).unwrap();
        let tokens = patch_tokens(
            self.record_thread.as_deref(),
            thread,
            count(self.record.len()),
            count(base),
            count(start),
            count(delete),
            count(rows.len()),
        );
        let decision = self.client.transcript_payload(true, true, tokens.is_some());
        match (decision, tokens) {
            (PayloadDecision::Apply, Some(tokens)) => {
                let held = self.record.len();
                let next: Vec<String> = tokens
                    .iter()
                    .map(|t| match (*t as usize).checked_sub(held) {
                        Some(i) => rows[i].clone(),
                        None => self.record[*t as usize].clone(),
                    })
                    .collect();
                self.client
                    .remember_transcript(Some(WORKSPACE), Some(thread), next.clone());
                self.record = next;
            }
            (PayloadDecision::Resend, _) => {
                self.request(RequestKind::FullTranscript, thread, None);
            }
            _ => {}
        }
    }

    fn shown(&self) -> Shown<Vec<String>> {
        let held = self.record_thread.is_some().then(|| self.record.clone());
        self.client.shown_transcript(
            Some(WORKSPACE),
            self.open.as_deref(),
            Some(WORKSPACE),
            self.record_thread.as_deref(),
            held,
        )
    }

    fn run(&mut self, effects: &[DesktopEffect]) {
        for effect in effects {
            if *effect == DesktopEffect::JumpToLatest {
                self.following = true;
                self.remaining = 0.0;
                self.jumps += 1;
            }
        }
    }

    fn level_key(&self) -> String {
        format!(
            "thinking:{WORKSPACE}:{}",
            self.open.as_deref().unwrap_or_default()
        )
    }

    fn ask(&self) -> (String, String) {
        (WORKSPACE.to_owned(), self.open.clone().unwrap_or_default())
    }
}

impl Surface for Window {
    fn open_running(&mut self, thread: &str) {
        self.open(thread);
        self.running = true;
    }

    // Like the window's hook: the core names the threads whose status it waits for.
    fn set_running(&mut self, thread: &str, running: bool) {
        self.running = running;
        let status = if running { "running" } else { "idle" };
        for (workspace, session) in self.client.release_watch() {
            if session == thread {
                self.client
                    .thread_status(&workspace, &session, Some(status));
            }
        }
    }

    fn press_stop(&mut self) {
        let (workspace, session) = self.ask();
        if let Some(stop) = self
            .client
            .stop_begin(&workspace, &session, self.running, false)
        {
            let id = self.request(RequestKind::Stop, &session, None);
            self.stops.insert(id, stop);
        }
    }

    fn stopping(&self) -> bool {
        let (workspace, session) = self.ask();
        self.client.stopping(&workspace, &session, self.running)
    }

    fn stop_offered(&self) -> bool {
        can_stop(self.running, false) && !self.stopping()
    }

    fn pass(&mut self, ms: u64) {
        self.now += ms;
        let now = self.now;
        for (at, stop) in std::mem::take(&mut self.stop_timers) {
            if at <= now {
                self.client.stop_expired(stop);
            } else {
                self.stop_timers.push((at, stop));
            }
        }
    }

    fn open(&mut self, thread: &str) {
        self.open = Some(thread.to_owned());
        self.client.draft_select(
            Some((WORKSPACE, thread)),
            "",
            u32::MAX,
            Some("pending-selection"),
        );
        self.request(RequestKind::Open, thread, None);
    }

    fn host_store(&mut self, thread: &str, rows: &[&str], draft: &str) {
        self.host.insert(thread.to_owned(), strings(rows));
        self.drafts.insert(thread.to_owned(), draft.to_owned());
    }

    fn loading(&self) -> bool {
        self.shown().loading
    }

    fn composer_text(&self) -> String {
        self.client.draft_text().to_owned()
    }

    fn host_rows(&mut self, thread: &str, rows: &[&str]) {
        self.host.insert(thread.to_owned(), strings(rows));
        self.push_record(thread);
    }

    fn host_update(&mut self, thread: &str, from: usize, rows: &[&str]) {
        let truth = self.host.entry(thread.to_owned()).or_default();
        let base = truth.len();
        truth.truncate(from);
        truth.extend(strings(rows));
        let rows = strings(rows);
        self.push_patch(thread, base, from, base - from, &rows);
    }

    fn host_misfit_update(&mut self, thread: &str) {
        let truth = self.host.entry(thread.to_owned()).or_default();
        let base = truth.len();
        truth.push("late".to_owned());
        self.push_patch(thread, base + 5, base, 0, &strings(&["late"]));
    }

    fn shown_rows(&self) -> Vec<String> {
        self.shown().record.unwrap_or_default()
    }

    fn type_text(&mut self, text: &str) {
        self.client.draft_edit(text);
    }

    fn submit(&mut self) {
        let (workspace, session) = self.ask();
        let text = self.client.draft_text().to_owned();
        self.client.draft_clear_for_submit();
        let (send, out) = self.client.send_begin(
            &workspace,
            &session,
            &text,
            &text,
            Vec::new(),
            self.running,
            None,
            [0; 16],
        );
        self.run(&out.effects);
        for effect in out.effects {
            if let DesktopEffect::Submit { text, .. } = effect {
                let id = self.request(RequestKind::Send, &session, Some(text));
                self.sends.insert(id, send);
            }
        }
    }

    fn pending(&self) -> bool {
        let (workspace, session) = self.ask();
        self.client.send_pending(&workspace, &session)
    }

    fn take_requests(&mut self) -> Vec<Request> {
        std::mem::take(&mut self.requests)
    }

    fn reply(&mut self, reply: Reply) {
        if let Reply::Answer(request) | Reply::Failure(request, _) = &reply
            && request.kind == RequestKind::Archive
        {
            // The window drops the pending change when main answers.
            self.archiving.remove(&request.id);
            return;
        }
        if let Reply::Answer(request) | Reply::Failure(request, _) = &reply
            && request.kind == RequestKind::Stop
        {
            let ok = matches!(reply, Reply::Answer(_));
            for effect in self
                .client
                .stop_settled(self.stops[&request.id], ok)
                .effects
            {
                if let DesktopEffect::ArmStopTimer { stop, ms } = effect {
                    self.stop_timers.push((self.now + u64::from(ms), stop));
                }
            }
            return;
        }
        match reply {
            Reply::Answer(request) if request.kind == RequestKind::FullTranscript => {
                self.push_record(&request.thread);
            }
            Reply::Answer(request) if request.kind == RequestKind::Open => {
                self.push_record(&request.thread);
                self.nonce += 1;
                let draft = self
                    .drafts
                    .get(&request.thread)
                    .cloned()
                    .unwrap_or_default();
                let key = Some((WORKSPACE, request.thread.as_str()));
                self.client
                    .draft_select(key, &draft, self.nonce, Some("selection"));
                self.client
                    .draft_host_snapshot(&draft, self.nonce, Some("selection"));
            }
            Reply::Answer(request) if request.kind == RequestKind::Pick => {
                let ticket = self.picks[&request.id];
                let key = self.level_key();
                self.client.value_settle(&key, ticket, true, false);
            }
            Reply::Failure(request, _) if request.kind == RequestKind::Pick => {
                let ticket = self.picks[&request.id];
                let key = self.level_key();
                self.client.value_settle(&key, ticket, false, false);
            }
            Reply::Answer(request) => {
                let send = self.sends[&request.id];
                let text = request.text.unwrap_or_default();
                self.client.send_settled(send, Some(""), None, &text, false);
            }
            Reply::Failure(request, _) => {
                let send = self.sends[&request.id];
                let text = request.text.unwrap_or_default();
                self.client.send_settled(send, None, None, &text, false);
            }
        }
    }

    fn view_at(&mut self, remaining: f64, following: bool) {
        self.remaining = remaining;
        self.following = following;
    }

    fn jump_button(&mut self) -> JumpButton {
        let thread = format!("{WORKSPACE}:{}", self.open.clone().unwrap_or_default());
        let marker = format!(
            "{}:{}",
            self.shown_rows().len(),
            self.shown_rows().last().cloned().unwrap_or_default()
        );
        self.client
            .viewport_button(&thread, self.following, self.remaining, &marker)
    }

    fn follows(&mut self) -> bool {
        self.following
    }

    fn to_bottom_requests(&self) -> u32 {
        self.jumps
    }

    fn list_rows(&mut self, threads: &[ListThread]) -> Vec<ListRow> {
        self.threads = threads.to_vec();
        list(threads)
    }

    fn list_active(&mut self, threads: &[ListThread]) -> u32 {
        let marks: Vec<u8> = list(threads)
            .iter()
            .map(|row| u8::try_from(row.mark.number()).unwrap())
            .collect();
        folder_activity(&marks)[2]
    }

    fn open_at_level(&mut self, thread: &str, level: &str) {
        level.clone_into(&mut self.level);
        self.open(thread);
    }

    fn pick_level(&mut self, level: &str) {
        let (_, session) = self.ask();
        let id = self.request(RequestKind::Pick, &session, Some(level.to_owned()));
        let ticket = u32::try_from(id).unwrap();
        self.picks.insert(id, ticket);
        let key = self.level_key();
        self.client.value_start(key, ticket, level.to_owned());
    }

    fn shown_level(&self) -> String {
        self.client
            .value_shown(&self.level_key(), self.level.clone())
    }

    fn assert_failed_send(&self, text: &str, _error: &str) {
        assert_eq!(self.client.draft_text(), text);
    }

    fn listed(&mut self) -> Vec<String> {
        let hidden = |id: &str| {
            self.archiving.values().any(|(thread, change)| {
                let input = json!({
                    "field": change["field"],
                    "present": true,
                });
                let answer: Value =
                    serde_json::from_str(&edit(&input.to_string()).unwrap()).unwrap();
                thread == id && answer["set"] == "archivePending"
            })
        };
        let mut ids: Vec<String> = self
            .threads
            .iter()
            .filter(|t| !hidden(t.id))
            .map(|t| t.id.to_owned())
            .collect();
        ids.sort();
        ids
    }

    // The sidebar's button: it asks, then shows the change and calls main.
    fn press_archive(&mut self, thread: &str) -> Option<String> {
        let found = self
            .threads
            .iter()
            .find(|t| t.id == thread)
            .expect("a listed thread");
        if archive_asks(found.done) {
            self.asked = Some(question("archive", found.id).unwrap());
            return self.asked.clone();
        }
        let action = json!({ "kind": "archive", "threads": [[WORKSPACE, thread]] });
        let change = serde_json::from_str(&change_of(&action.to_string()).unwrap()).unwrap();
        let id = self.request(RequestKind::Archive, thread, None);
        self.archiving.insert(id, (thread.to_owned(), change));
        None
    }

    fn rename_project(&mut self, typed: &str) {
        let name = typed.trim();
        if name_changes(&utf16("P"), &utf16(name)) {
            self.request(RequestKind::Rename, "", Some(name.to_owned()));
        }
    }

    fn offers_stop(&mut self, threads: &[ListThread], thread: &str) -> bool {
        self.threads = threads.to_vec();
        let found = threads
            .iter()
            .find(|t| t.id == thread)
            .expect("a listed thread");
        can_stop(found.running, found.lead.is_some())
    }
}

client_core_suite!(window);

#[test]
fn a_window_send_carries_an_id_made_from_the_random_bytes() {
    let submit = |random: [u8; 16]| {
        let mut client = DesktopClient::<Vec<String>, String>::new();
        let (_, out) =
            client.send_begin(WORKSPACE, "a", "hi", "hi", Vec::new(), false, None, random);
        out.effects
            .into_iter()
            .find_map(|effect| match effect {
                DesktopEffect::Submit {
                    send, message_id, ..
                } => Some((send, message_id)),
                _ => None,
            })
            .expect("a submit")
    };
    assert_eq!(submit([171; 16]), (1, format!("m-{}", "ab".repeat(16))));
    assert_eq!(submit([1; 16]), (1, format!("m-{}", "01".repeat(16))));
}

#[test]
fn a_failed_send_is_kept_when_its_text_cannot_go_back() {
    let send = |typed_after: Option<&str>| {
        let mut client = DesktopClient::<Vec<String>, String>::new();
        client.draft_select(Some((WORKSPACE, "a")), "", u32::MAX, None);
        client.draft_edit("one");
        client.draft_clear_for_submit();
        let (send, out) = client.send_begin(
            WORKSPACE,
            "a",
            "one",
            "one",
            Vec::new(),
            false,
            None,
            [171; 16],
        );
        let message = out
            .effects
            .into_iter()
            .find_map(|effect| match effect {
                DesktopEffect::Submit { message_id, .. } => Some(message_id),
                _ => None,
            })
            .expect("a submit");
        if let Some(text) = typed_after {
            client.draft_edit(text);
        }
        client.send_settled(send, Some("one"), Some("No API key"), "one", false);
        (client, message)
    };

    let (client, message) = send(Some("newer"));
    assert_eq!(client.draft_text(), "newer");
    let kept: Vec<(&str, &str, &str)> = client
        .failed(WORKSPACE, "a")
        .iter()
        .map(|f| (f.id.as_str(), f.text.as_str(), f.reason.as_str()))
        .collect();
    assert_eq!(kept, [(message.as_str(), "one", "No API key")]);

    let (client, _) = send(None);
    assert_eq!(client.draft_text(), "one");
    assert!(client.failed(WORKSPACE, "a").is_empty());
}

fn utf16(text: &str) -> Vec<u16> {
    text.encode_utf16().collect()
}

#[test]
fn a_send_that_settles_after_a_thread_switch_leaves_the_shown_composer_alone() {
    let mut client = DesktopClient::<Vec<String>, String>::new();
    client.draft_select(Some((WORKSPACE, "e")), "", 1, Some("selection"));
    client.draft_edit("unrelated 6");
    client.draft_clear_for_submit();
    let (send, _) = client.send_begin(
        WORKSPACE,
        "e",
        "unrelated 6",
        "unrelated 6",
        Vec::new(),
        false,
        None,
        [7; 16],
    );
    // The user opens thread a before the send to e settles.
    client.draft_select(Some((WORKSPACE, "a")), "", 2, Some("selection"));
    client.draft_host_snapshot("", 2, Some("selection"));
    // The send to e fails with no state (as when the app quits during it).
    let out = client.send_settled(send, None, None, "unrelated 6", false);
    assert_eq!(out.show, None);
    assert_eq!(client.draft_text(), "");
    assert!(
        client.draft_timer_fired().effects.is_empty(),
        "nothing of e is saved as a's draft"
    );
}
