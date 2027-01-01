//! The window surface of the shared suite: `DesktopClient` driven the way the window's facade drives it.

use pi_client_core::card_answers::CardAnswer;
use pi_client_core::client_core_suite;
use pi_client_core::outgoing::{Failed, Row, RowState};
use pi_client_core::queue_changes::Queued;
use pi_client_core::testing::{
    CardRow, HostQueued, ListRow, ListThread, Listed, QueueRow, Reply, Request, RequestKind, Shows,
    Surface,
};
use pi_client_core::thread_marks::{Facts, Mark};
use pi_client_core::viewport::JumpButton;
use pi_client_wasm::{
    DesktopClient, DesktopEffect, EditThread, PayloadDecision, QueuedEditSnapshot, Shown,
    archive_asks, build_thread_list, can_stop, change_of, edit, folder_activity, mark_facts,
    name_changes, patch_tokens, question, thread_mark,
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
    /// The failed messages the fake main keeps.
    kept: Vec<Failed>,
    /// The id of the message sent last, and the thread of each send.
    sent: String,
    messages: HashMap<u32, Failed>,
    /// The message ids of the host's transcript rows, its queue, and the messages pi took.
    shown_ids: Vec<String>,
    queue: Vec<Queued>,
    started: Vec<Queued>,
    /// The attachments the composer holds while it edits a queued message, and main's draft from
    /// before the edit.
    editing: Vec<String>,
    earlier: String,
    /// The queue changes and card answers not answered yet, by request.
    changes: HashMap<u64, String>,
    answers: HashMap<u64, String>,
    cards: Vec<String>,
    ticked: Option<(String, u32)>,
    randoms: u8,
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
        kept: Vec::new(),
        sent: String::new(),
        messages: HashMap::new(),
        shown_ids: Vec::new(),
        queue: Vec::new(),
        started: Vec::new(),
        editing: Vec::new(),
        earlier: String::new(),
        changes: HashMap::new(),
        answers: HashMap::new(),
        cards: Vec::new(),
        ticked: None,
        randoms: 0,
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
            card: None,
        });
        self.next_request
    }

    /// The rows the window draws after the transcript.
    fn after_transcript(&mut self) -> Vec<Row> {
        let (workspace, session) = self.ask();
        self.client.rows(
            &workspace,
            &session,
            &self.shown_ids,
            self.queue.clone(),
            &self.started,
            &self.kept,
        )
    }

    fn queued_id(&mut self, text: &str) -> String {
        self.after_transcript()
            .into_iter()
            .find(|row| {
                row.text == text && matches!(row.state, RowState::Queued | RowState::Steering)
            })
            .unwrap_or_else(|| panic!("no queued row {text:?}"))
            .id
    }

    fn change_queued(&mut self, text: &str, delete: bool) {
        let id = self.queued_id(text);
        let (workspace, session) = self.ask();
        if let Some(change) = self
            .client
            .queue_change_begin(&workspace, &session, &id, delete)
        {
            let kind = if delete {
                RequestKind::Delete
            } else {
                RequestKind::Steer
            };
            let request = self.request(kind, &session, None);
            self.changes.insert(request, change);
        }
    }

    fn random(&mut self) -> [u8; 16] {
        self.randoms += 1;
        [self.randoms; 16]
    }

    fn answer_card(&mut self, card: String) {
        let (workspace, session) = self.ask();
        let thread = format!("{workspace}:{session}");
        let draft = self.client.draft_text().to_owned();
        let option = self
            .ticked
            .take()
            .filter(|(id, _)| *id == card)
            .map(|(_, at)| (at, ["Yes", "No"][at as usize].to_owned()));
        let answer = CardAnswer {
            card: card.clone(),
            card_thread: thread.clone(),
            thread,
            option,
            text: draft.clone(),
            draft: draft.clone(),
            ..CardAnswer::default()
        };
        let random = self.random();
        let (id, out) = self
            .client
            .card_answer_begin(answer, random)
            .expect("an open card");
        self.run(&out.effects);
        let request = self.request(RequestKind::CardAnswer, &session, Some(draft));
        self.requests.last_mut().expect("just made").card = Some(card);
        self.answers.insert(request, id);
    }

    fn card_answer_settled(&mut self, request: &Request, error: Option<&str>) {
        let id = self.answers[&request.id].clone();
        let card = request.card.clone().expect("an answer of a card");
        let card_open = self.cards.contains(&card);
        // Main keeps the text of an answer its card is no longer there for.
        let mut kept = Vec::new();
        if let Some(reason) = error
            && !card_open
        {
            let (workspace, session) = self.ask();
            self.kept.push(Failed {
                id: id.clone(),
                thread: format!("{workspace}:{session}"),
                text: request.text.clone().unwrap_or_default(),
                reason: reason.to_owned(),
                attachments: Vec::new(),
                retryable: true,
            });
            kept.push(id.clone());
        }
        let out = self
            .client
            .card_answer_settled(&id, error, card_open, &kept);
        for effect in out.effects {
            if let DesktopEffect::TickCard { card, option } = effect {
                self.ticked = Some((card, option));
            }
        }
    }

    /// Adds a user row of the host's transcript with the message id `id`.
    fn list_user_row(&mut self, id: String, text: String) {
        let thread = self.open.clone().expect("a thread is open");
        let rows = self.host.entry(thread.clone()).or_default();
        rows.push(text);
        let rows = rows.clone();
        self.shown_ids.push(id);
        self.client
            .remember_transcript(Some(WORKSPACE), Some(&thread), rows.clone());
        self.record = rows;
        self.record_thread = Some(thread);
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

impl Window {
    fn submitted(&mut self, send: u32, session: &str, effects: Vec<DesktopEffect>) {
        for effect in effects {
            if let DesktopEffect::Submit {
                text,
                message_id,
                edited_message_id,
                ..
            } = effect
            {
                if edited_message_id.is_some() {
                    let id = self.request(RequestKind::QueuedEdit, session, Some(text));
                    self.sends.insert(id, send);
                    continue;
                }
                self.sent.clone_from(&message_id);
                self.messages.insert(
                    send,
                    Failed {
                        id: message_id,
                        thread: format!("{WORKSPACE}:{session}"),
                        text: text.clone(),
                        reason: String::new(),
                        attachments: Vec::new(),
                        retryable: true,
                    },
                );
                let id = self.request(RequestKind::Send, session, Some(text));
                self.sends.insert(id, send);
            }
        }
    }

    fn failed_id(&mut self, text: &str) -> Option<String> {
        let (workspace, session) = self.ask();
        self.client
            .rows(&workspace, &session, &[], Vec::new(), &[], &self.kept)
            .into_iter()
            .find(|row| row.text == text && matches!(row.state, RowState::Failed(_)))
            .map(|row| row.id)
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
        if let Some(card) = self.shown_card() {
            self.answer_card(card.id);
            return;
        }
        let (workspace, session) = self.ask();
        let text = self.client.draft_text().to_owned();
        self.client.draft_clear_for_submit();
        let (send, out) = self.client.send_begin(
            &workspace,
            &session,
            &text,
            &text,
            std::mem::take(&mut self.editing),
            self.running,
            None,
            false,
            [0; 16],
        );
        if let Some(show) = &out.show {
            assert_eq!(show, self.client.draft_text());
        }
        self.run(&out.effects);
        self.submitted(send, &session, out.effects);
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
        let (Reply::Answer(request) | Reply::Failure(request, _)) = &reply;
        {
            let error = match &reply {
                Reply::Failure(_, reason) => Some(reason.as_str()),
                Reply::Answer(_) => None,
            };
            match request.kind {
                RequestKind::Steer | RequestKind::Delete => {
                    let change = self.changes[&request.id].clone();
                    self.client.queue_change_settled(&change, error);
                    return;
                }
                RequestKind::CardAnswer => {
                    self.card_answer_settled(request, error);
                    return;
                }
                // Main hands back the draft from before the edit; a refused one stays in the core.
                RequestKind::QueuedEdit => {
                    let send = self.sends[&request.id];
                    let text = request.text.clone().unwrap_or_default();
                    let earlier = self.earlier.clone();
                    self.client
                        .send_settled(send, Some(&earlier), error, &text, false, &[]);
                    return;
                }
                _ => {}
            }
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
                self.client
                    .send_settled(send, Some(""), None, &text, false, &[]);
            }
            // Main keeps the message and hands back an empty draft.
            Reply::Failure(request, reason) => {
                let send = self.sends[&request.id];
                let text = request.text.unwrap_or_default();
                let mut failed = self.messages[&send].clone();
                failed.reason.clone_from(&reason);
                let id = failed.id.clone();
                self.kept.push(failed);
                self.client
                    .send_settled(send, Some(""), Some(&reason), &text, false, &[id]);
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

    fn shows(&mut self, text: &str) -> Vec<Shows> {
        let mut shows: Vec<Shows> = self
            .shown_rows()
            .into_iter()
            .filter(|row| row == text)
            .map(|_| Shows::Transcript)
            .collect();
        shows.extend(
            self.after_transcript()
                .into_iter()
                .filter(|row| row.text == text)
                .map(|row| match row.state {
                    RowState::Failed(reason) => Shows::Failed(reason),
                    RowState::Queued | RowState::Steering => Shows::Queued,
                    RowState::Started => Shows::Transcript,
                    _ => Shows::Sending,
                }),
        );
        shows
    }

    fn host_lists_sent(&mut self, listed: Listed) {
        let thread = self.open.clone().expect("a thread is open");
        let message = Queued {
            id: self.sent.clone(),
            text: "hello".to_owned(),
            ..Queued::default()
        };
        self.queue = Vec::new();
        self.started = Vec::new();
        if self.shown_ids.contains(&self.sent) {
            self.shown_ids.clear();
            let rows = self.host.entry(thread.clone()).or_default();
            rows.pop();
            let rows = rows.clone();
            self.client
                .remember_transcript(Some(WORKSPACE), Some(&thread), rows.clone());
            self.record = rows;
        }
        match listed {
            Listed::Transcript => self.list_user_row(message.id, message.text),
            Listed::Queue => self.queue.push(message),
            Listed::Taken => self.started.push(message),
            Listed::Nowhere => {}
        }
    }

    fn sent_id(&self) -> String {
        self.sent.clone()
    }

    fn press_retry(&mut self, text: &str) {
        let (workspace, session) = self.ask();
        let Some(id) = self.failed_id(text) else {
            return;
        };
        let retried =
            self.client
                .retry_failed(&workspace, &session, &id, &self.kept, self.running, None);
        if let Some((send, out)) = retried {
            // Main takes it off its list and sends it.
            self.kept.retain(|f| f.id != id);
            self.run(&out.effects);
            self.submitted(send, &session, out.effects);
        }
    }

    fn press_edit(&mut self, text: &str) {
        let (workspace, session) = self.ask();
        let id = self.failed_id(text).expect("a failed row");
        let out = self
            .client
            .edit_failed(&workspace, &session, &id, &self.kept);
        for effect in out.effects {
            if let DesktopEffect::EditFailed { message_id, .. } = effect {
                self.kept.retain(|f| f.id != message_id);
            }
        }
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

    fn host_queue(&mut self, queue: &[HostQueued]) {
        self.queue = queue
            .iter()
            .map(|q| Queued {
                id: q.id.to_owned(),
                text: q.text.to_owned(),
                attachments: (0..q.attachments)
                    .map(|n| format!("{}-{n}", q.id))
                    .collect(),
                steering: q.steering,
                can_steer: !q.steering,
                can_edit: !q.steering,
                can_delete: true,
                ..Queued::default()
            })
            .collect();
        let _ = self.after_transcript();
    }

    fn queue_rows(&mut self) -> Vec<QueueRow> {
        self.after_transcript()
            .into_iter()
            .filter(|row| matches!(row.state, RowState::Queued | RowState::Steering))
            .map(|row| QueueRow {
                actions: row.can_steer || row.can_edit || row.can_delete,
                steering: row.state == RowState::Steering,
                attachments: u32::try_from(row.attachments.len()).unwrap(),
                text: row.text,
                error: row.error,
            })
            .collect()
    }

    fn press_steer(&mut self, text: &str) {
        self.change_queued(text, false);
    }

    fn press_delete(&mut self, text: &str) {
        self.change_queued(text, true);
    }

    // The window fills the composer at the click; main then says it edits the message.
    fn press_edit_queued(&mut self, text: &str) {
        let id = self.queued_id(text);
        let (workspace, session) = self.ask();
        let attachments = self
            .queue
            .iter()
            .find(|q| q.id == id)
            .map(|q| q.attachments.clone())
            .unwrap_or_default();
        self.earlier = self.composer_text();
        self.client.queued_edit_begin(&workspace, &session, &id);
        self.editing = attachments;
        self.client.draft_queued_edit(QueuedEditSnapshot {
            thread: Some(EditThread {
                workspace_id: workspace,
                session_id: session,
            }),
            editing: Some(id),
            overtaken: None,
        });
    }

    fn host_cards(&mut self, cards: &[&str]) {
        self.cards = strings(cards);
    }

    fn shown_card(&mut self) -> Option<CardRow> {
        let (workspace, session) = self.ask();
        let id = self
            .cards
            .iter()
            .find(|card| !self.client.card_answered(&workspace, &session, card))?
            .clone();
        let ticked = self
            .ticked
            .as_ref()
            .filter(|(card, _)| *card == id)
            .map(|(_, at)| *at);
        Some(CardRow { id, ticked })
    }

    fn tick(&mut self, option: u32) {
        let card = self.shown_card().expect("a shown card").id;
        self.ticked = Some((card, option));
    }

    fn answer_error(&mut self) -> Option<String> {
        let card = self.shown_card()?.id;
        let (workspace, session) = self.ask();
        self.client
            .card_error(&workspace, &session, &card)
            .map(str::to_owned)
    }

    fn host_lists_answer(&mut self, request: &Request) {
        let id = self.answers[&request.id].clone();
        self.list_user_row(id, request.text.clone().expect("an answer with text"));
    }
}

client_core_suite!(window);

#[test]
fn a_window_send_carries_an_id_made_from_the_random_bytes() {
    let submit = |random: [u8; 16]| {
        let mut client = DesktopClient::<Vec<String>, String>::new();
        let (_, out) = client.send_begin(
            WORKSPACE,
            "a",
            "hi",
            "hi",
            Vec::new(),
            false,
            None,
            false,
            random,
        );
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
        false,
        [7; 16],
    );
    // The user opens thread a before the send to e settles.
    client.draft_select(Some((WORKSPACE, "a")), "", 2, Some("selection"));
    client.draft_host_snapshot("", 2, Some("selection"));
    // The send to e fails with no state (as when the app quits during it).
    let out = client.send_settled(send, None, None, "unrelated 6", false, &[]);
    assert_eq!(out.show, None);
    assert_eq!(client.draft_text(), "");
    assert!(
        client.draft_timer_fired().effects.is_empty(),
        "nothing of e is saved as a's draft"
    );
}

#[test]
fn attachments_show_until_the_host_lists_or_refuses_them() {
    let mut client = DesktopClient::<Vec<String>, String>::new();
    let ids = |of: &[&str]| of.iter().map(|id| (*id).to_owned()).collect::<Vec<_>>();
    client.attachment_add_begin(WORKSPACE, "a", ids(&["one"]));
    client.attachment_add_begin(WORKSPACE, "a", ids(&["two"]));
    assert_eq!(
        client.attachments_adding(WORKSPACE, "a", &[]),
        ids(&["one", "two"])
    );
    assert!(client.attachments_adding(WORKSPACE, "b", &[]).is_empty());
    assert_eq!(
        client.attachments_adding(WORKSPACE, "a", &ids(&["one"])),
        ids(&["two"])
    );
    client.attachment_add_settled(&ids(&["two"]));
    assert_eq!(
        client.attachments_adding(WORKSPACE, "a", &[]),
        ids(&["one"])
    );

    client.attachment_remove_begin("one");
    assert_eq!(client.hidden_attachment_ids(), ids(&["one"]));
    client.attachment_remove_settled("one");
    assert!(client.hidden_attachment_ids().is_empty());
}
