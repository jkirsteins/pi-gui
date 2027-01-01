//! The suite every surface runs against the fake host.

#![allow(
    clippy::missing_panics_doc,
    reason = "every case is a test: it panics when the surface is wrong"
)]

use super::host::{FakeHost, Plan, Reply, Request, RequestKind};
use crate::thread_marks::Mark;
use crate::viewport::JumpButton;

/// A thread of the list the host shows. A `lead` makes it a task member of that thread.
#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is a separate fact"
)]
#[derive(Clone, Copy, Debug, Default)]
pub struct ListThread {
    /// Its ID.
    pub id: &'static str,
    /// A question is open.
    pub needs_you: bool,
    /// It runs.
    pub running: bool,
    /// Its task is ready for the user.
    pub ready: bool,
    /// Its last run failed.
    pub failed: bool,
    /// The task lead it works for.
    pub lead: Option<&'static str>,
    /// Its task is done.
    pub done: bool,
}

/// A top row of the list and the mark it shows.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ListRow {
    /// The thread.
    pub id: String,
    /// Its mark.
    pub mark: Mark,
    /// Whether only threads under the row give the mark.
    pub rolled_up: bool,
}

/// A place a message shows.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Shows {
    /// A row after the transcript, on its way.
    Sending,
    /// A row after the transcript, with why it failed.
    Failed(String),
    /// A row of the host's transcript.
    Transcript,
    /// An entry of the host's queue.
    Queued,
}

/// A message of the host's queue. Steer, Edit and Delete are allowed unless it steers.
#[derive(Clone, Copy, Debug, Default)]
pub struct HostQueued {
    /// Its message id.
    pub id: &'static str,
    /// Its text.
    pub text: &'static str,
    /// How many attachments it has.
    pub attachments: u32,
    /// Whether it steers the running turn.
    pub steering: bool,
}

/// A queued row the view shows.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct QueueRow {
    /// Its text.
    pub text: String,
    /// How many attachments it shows.
    pub attachments: u32,
    /// Whether it is marked as steering.
    pub steering: bool,
    /// Why its last change failed.
    pub error: Option<String>,
    /// Whether it offers any action.
    pub actions: bool,
}

/// The card the view shows.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CardRow {
    /// Its request id.
    pub id: String,
    /// The ticked option.
    pub ticked: Option<u32>,
}

/// Where the host lists the message sent last.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Listed {
    /// In its transcript.
    Transcript,
    /// In its queue.
    Queue,
    /// Taken out of its queue, and not in its transcript yet. A host that publishes both at once
    /// publishes nothing here.
    Taken,
    /// In neither.
    Nowhere,
}

/// A surface under test: the phone core or the window core, driven through the same moves.
pub trait Surface {
    /// Opens a thread, which makes a `RequestKind::Open` request; the host's reply to it brings the stored rows and draft.
    fn open(&mut self, thread: &str);
    /// The host publishes a whole transcript of `thread`.
    fn host_rows(&mut self, thread: &str, rows: &[&str]);
    /// The host replaces the rows of `thread` from row `from` on with `rows`.
    fn host_update(&mut self, thread: &str, from: usize, rows: &[&str]);
    /// The host adds the row "late" and publishes a change that does not fit what is held.
    fn host_misfit_update(&mut self, thread: &str);
    /// The rows shown for the open thread.
    fn shown_rows(&self) -> Vec<String>;
    /// Sets what the host answers the next open of `thread` with: its rows and its draft. Nothing is pushed.
    fn host_store(&mut self, thread: &str, rows: &[&str], draft: &str);
    /// Whether the open thread shows a loading state.
    fn loading(&self) -> bool;
    /// The text the composer shows.
    fn composer_text(&self) -> String;
    /// The user types into the composer.
    fn type_text(&mut self, text: &str);
    /// The user sends the composer text.
    fn submit(&mut self);
    /// Whether a send waits for the host.
    fn pending(&self) -> bool;
    /// The requests the surface made since the last call.
    fn take_requests(&mut self) -> Vec<Request>;
    /// The host's reply reaches the surface.
    fn reply(&mut self, reply: Reply);
    /// The view now sits `remaining` from the bottom, following new output or not.
    fn view_at(&mut self, remaining: f64, following: bool);
    /// The jump button decided for the current rows and view.
    fn jump_button(&mut self) -> JumpButton;
    /// Whether the view follows new output.
    fn follows(&mut self) -> bool;
    /// How many times the surface asked to go to the bottom.
    fn to_bottom_requests(&self) -> u32;
    /// The top rows the list shows for these threads, in any order.
    fn list_rows(&mut self, threads: &[ListThread]) -> Vec<ListRow>;
    /// How many rows the folded folder of these threads counts as active.
    fn list_active(&mut self, threads: &[ListThread]) -> u32;
    /// Opens `thread` idle with the thinking level `level`, ready to pick.
    fn open_at_level(&mut self, thread: &str, level: &str);
    /// The user picks a thinking level, which makes a `RequestKind::Pick` request.
    fn pick_level(&mut self, level: &str);
    /// The thinking level shown for the open thread.
    fn shown_level(&self) -> String;
    /// Every place the view shows a message with this text.
    fn shows(&mut self, text: &str) -> Vec<Shows>;
    /// The host publishes where it lists the message sent last.
    fn host_lists_sent(&mut self, listed: Listed);
    /// The message id of the message sent last.
    fn sent_id(&self) -> String;
    /// The user presses Retry on the failed row with this text.
    fn press_retry(&mut self, text: &str);
    /// The user presses Edit on the failed row with this text.
    fn press_edit(&mut self, text: &str);
    /// The threads the list shows now, sorted by ID.
    fn listed(&mut self) -> Vec<String>;
    /// The user archives a listed thread from its row; returns the question, when one asks first.
    /// A thread's title is its ID.
    fn press_archive(&mut self, thread: &str) -> Option<String>;
    /// The user renames the project, which is called `P`, to what they typed.
    fn rename_project(&mut self, typed: &str);
    /// Whether Stop is offered when `thread`, one of `threads`, is open.
    fn offers_stop(&mut self, threads: &[ListThread], thread: &str) -> bool;
    /// Opens `thread` while it runs.
    fn open_running(&mut self, thread: &str);
    /// The host publishes whether `thread` runs.
    fn set_running(&mut self, thread: &str, running: bool);
    /// The user presses Stop on the open thread, which makes a `RequestKind::Stop` request.
    fn press_stop(&mut self);
    /// Whether the open thread shows that it is stopping.
    fn stopping(&self) -> bool;
    /// Whether Stop is offered for the open thread.
    fn stop_offered(&self) -> bool;
    /// Moves the surface's clock on.
    fn pass(&mut self, ms: u64);
    /// The host publishes these messages as the queue of the open thread.
    fn host_queue(&mut self, queue: &[HostQueued]);
    /// The queued rows the view shows, in order.
    fn queue_rows(&mut self) -> Vec<QueueRow>;
    /// The user presses Steer on the queued row with this text, which makes a `RequestKind::Steer` request.
    fn press_steer(&mut self, text: &str);
    /// The user presses Delete on the queued row with this text, which makes a `RequestKind::Delete` request.
    fn press_delete(&mut self, text: &str);
    /// The user presses Edit on the queued row with this text, and the host opens the edit at
    /// once. The next `submit` makes a `RequestKind::QueuedEdit` request.
    fn press_edit_queued(&mut self, text: &str);
    /// The host publishes these cards of the open thread, each with the options "Yes" and "No".
    fn host_cards(&mut self, cards: &[&str]);
    /// The card the view shows.
    fn shown_card(&mut self) -> Option<CardRow>;
    /// The user ticks an option of the shown card. `submit` then sends a `RequestKind::CardAnswer` request.
    fn tick(&mut self, option: u32);
    /// The error the view shows for an answer.
    fn answer_error(&mut self) -> Option<String>;
    /// The host lists the text of the answer `request` in its transcript.
    fn host_lists_answer(&mut self, request: &Request);
}

fn rows(of: &[&str]) -> Vec<String> {
    of.iter().map(|r| (*r).to_owned()).collect()
}

fn start(surface: &mut impl Surface) {
    surface.open("t1");
    surface.host_rows("t1", &["a", "b", "c"]);
    assert_eq!(surface.shown_rows(), rows(&["a", "b", "c"]));
}

fn send_one(surface: &mut impl Surface, host: &mut FakeHost) {
    start(surface);
    surface.type_text("hello");
    surface.submit();
    let sends: Vec<_> = surface
        .take_requests()
        .into_iter()
        .filter(|r| r.kind == RequestKind::Send)
        .collect();
    assert_eq!(sends.len(), 1, "one send request");
    assert_eq!(sends[0].text.as_deref(), Some("hello"));
    for request in sends {
        host.receive(request);
    }
}

fn deliver(surface: &mut impl Surface, replies: Vec<Reply>) {
    for reply in replies {
        surface.reply(reply);
    }
}

/// A held send stays pending until the test releases it.
pub fn held_send_stays_pending_until_released(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Send, Plan::Hold);
    send_one(surface, &mut host);
    assert!(surface.pending());
    assert!(host.advance(10_000).is_empty());
    assert!(surface.pending());
    let id = host.held()[0];
    surface.reply(host.release(id).expect("held request"));
    assert!(!surface.pending());
}

/// A delayed send ends pending once the delay passed.
pub fn delayed_send_ends_pending_after_the_delay(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Send, Plan::Delay(200));
    send_one(surface, &mut host);
    assert!(surface.pending());
    assert!(host.advance(199).is_empty());
    assert!(surface.pending());
    deliver(surface, host.advance(1));
    assert!(!surface.pending());
}

/// A failed send ends pending and leaves this surface's outcome.
pub fn failed_send_ends_pending_with_the_surface_outcome(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Send, Plan::Fail("desktop refused".into()));
    send_one(surface, &mut host);
    deliver(surface, host.advance(0));
    assert!(!surface.pending());
    assert_eq!(
        surface.shows("hello"),
        [Shows::Failed("desktop refused".into())]
    );
    assert_eq!(surface.composer_text(), "");
}

/// A sent message shows exactly once when the host lists it in its transcript.
fn sent_then_in_the_transcript(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Send, Plan::Hold);
    send_one(surface, &mut host);
    assert_eq!(surface.shows("hello"), [Shows::Sending]);
    surface.host_lists_sent(Listed::Transcript);
    assert_eq!(surface.shows("hello"), [Shows::Transcript]);
    let id = host.held()[0];
    surface.reply(host.release(id).expect("held send"));
    assert_eq!(surface.shows("hello"), [Shows::Transcript]);
}

fn sent_then_queued(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Send, Plan::Hold);
    send_one(surface, &mut host);
    assert_eq!(surface.shows("hello"), [Shows::Sending]);
    surface.host_lists_sent(Listed::Queue);
    assert_eq!(surface.shows("hello"), [Shows::Queued]);
    let id = host.held()[0];
    surface.reply(host.release(id).expect("held send"));
    assert_eq!(surface.shows("hello"), [Shows::Queued]);
    surface.host_lists_sent(Listed::Taken);
    assert!(
        matches!(
            surface.shows("hello").as_slice(),
            [Shows::Queued | Shows::Transcript]
        ),
        "once while it is taken: {:?}",
        surface.shows("hello")
    );
    surface.host_lists_sent(Listed::Transcript);
    assert_eq!(surface.shows("hello"), [Shows::Transcript]);
}

fn sent_then_taken_out_and_refused(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Send, Plan::Hold);
    send_one(surface, &mut host);
    assert_eq!(surface.shows("hello"), [Shows::Sending]);
    surface.host_lists_sent(Listed::Transcript);
    assert_eq!(surface.shows("hello"), [Shows::Transcript]);
    surface.host_lists_sent(Listed::Nowhere);
    assert_eq!(surface.shows("hello"), [Shows::Sending]);
    let id = host.held()[0];
    surface.reply(host.refuse(id, "No API key").expect("held send"));
    assert_eq!(surface.shows("hello"), [Shows::Failed("No API key".into())]);
}

/// A sent message shows exactly once, whatever order the host's updates come in.
pub fn a_sent_message_shows_once_in_every_order_of_updates<S: Surface>(make: impl Fn() -> S) {
    sent_then_in_the_transcript(&mut make());
    sent_then_queued(&mut make());
    sent_then_taken_out_and_refused(&mut make());
}

/// Retry sends a failed message again with its id; Edit puts it above the typed text.
pub fn retry_and_edit_of_a_failed_message(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Send, Plan::Hold);
    start(surface);
    surface.type_text("one");
    surface.submit();
    for request in requests_of(surface, RequestKind::Send) {
        host.receive(request);
    }
    let first = surface.sent_id();
    let id = host.held()[0];
    surface.reply(host.refuse(id, "No API key").expect("held send"));
    assert_eq!(surface.shows("one"), [Shows::Failed("No API key".into())]);
    surface.type_text("typed");
    surface.press_retry("one");
    surface.press_retry("one");
    let again = requests_of(surface, RequestKind::Send);
    assert_eq!(again.len(), 1, "one send goes out");
    assert_eq!(again[0].text.as_deref(), Some("one"));
    assert_eq!(surface.sent_id(), first, "with the same message id");
    assert_eq!(surface.shows("one"), [Shows::Sending]);
    assert_eq!(surface.composer_text(), "typed");
    for request in again {
        host.receive(request);
    }
    let id = host.held()[0];
    surface.reply(host.refuse(id, "No API key").expect("held send"));
    surface.press_edit("one");
    assert_eq!(surface.composer_text(), "one\n\ntyped");
    assert!(surface.shows("one").is_empty());
}

/// A change replaces the rows from the changed row on.
pub fn transcript_update_replaces_rows_from_the_changed_row(surface: &mut impl Surface) {
    start(surface);
    surface.host_update("t1", 1, &["B", "C", "d"]);
    assert_eq!(surface.shown_rows(), rows(&["a", "B", "C", "d"]));
}

/// Rows for a thread that is not open are dropped.
pub fn transcript_rows_for_another_thread_are_dropped(surface: &mut impl Surface) {
    start(surface);
    surface.host_rows("t2", &["x", "y"]);
    surface.host_update("t2", 0, &["z"]);
    assert_eq!(surface.shown_rows(), rows(&["a", "b", "c"]));
}

/// A change that does not fit asks for the whole transcript.
pub fn transcript_update_that_does_not_fit_asks_for_a_full_copy(surface: &mut impl Surface) {
    start(surface);
    let _ = surface.take_requests();
    surface.host_misfit_update("t1");
    let asked = surface.take_requests();
    assert!(
        asked
            .iter()
            .any(|r| r.kind == RequestKind::FullTranscript && r.thread == "t1"),
        "a full copy is asked for: {asked:?}"
    );
    assert_eq!(surface.shown_rows(), rows(&["a", "b", "c"]));
}

/// The shown rows stay while the full copy is held, and change once it arrives.
pub fn held_full_copy_keeps_the_shown_rows_until_it_arrives(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::FullTranscript, Plan::Hold);
    start(surface);
    let _ = surface.take_requests();
    surface.host_misfit_update("t1");
    for request in surface.take_requests() {
        host.receive(request);
    }
    assert_eq!(host.held().len(), 1);
    assert!(host.advance(10_000).is_empty());
    assert_eq!(surface.shown_rows(), rows(&["a", "b", "c"]));
    let id = host.held()[0];
    surface.reply(host.release(id).expect("held request"));
    assert_eq!(surface.shown_rows(), rows(&["a", "b", "c", "late"]));
}

/// Opens `thread` with the host answering `rows` and `draft` at once.
fn open_answered(surface: &mut impl Surface, thread: &str, rows: &[&str], draft: &str) {
    let mut host = FakeHost::new();
    surface.host_store(thread, rows, draft);
    surface.open(thread);
    route_opens(surface, &mut host);
    deliver(surface, host.advance(0));
}

/// Sends the open requests the surface made to the host and drops the others.
fn route_opens(surface: &mut impl Surface, host: &mut FakeHost) {
    for request in surface.take_requests() {
        if request.kind == RequestKind::Open {
            host.receive(request);
        }
    }
}

/// A viewed thread shows its cached rows and draft while the host holds the open.
pub fn held_open_shows_the_cached_rows_and_draft(surface: &mut impl Surface) {
    open_answered(surface, "t1", &["a", "b", "c"], "");
    surface.type_text("draft one");
    open_answered(surface, "t2", &["x"], "");
    let mut host = FakeHost::new();
    host.plan(RequestKind::Open, Plan::Hold);
    surface.host_store("t1", &["a", "b", "c", "d"], "draft one");
    surface.open("t1");
    route_opens(surface, &mut host);
    assert_eq!(surface.shown_rows(), rows(&["a", "b", "c"]));
    assert_eq!(surface.composer_text(), "draft one");
    assert!(!surface.loading());
    let id = host.held()[0];
    surface.reply(host.release(id).expect("held open"));
    assert_eq!(surface.shown_rows(), rows(&["a", "b", "c", "d"]));
    assert_eq!(surface.composer_text(), "draft one");
    assert!(!surface.loading());
}

/// A cold open shows loading, takes typing, and the host's answer keeps the typed text.
pub fn cold_open_shows_loading_and_keeps_typed_text(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Open, Plan::Hold);
    surface.host_store("t3", &["p", "q"], "");
    surface.open("t3");
    route_opens(surface, &mut host);
    surface.type_text("hi");
    assert!(surface.shown_rows().is_empty());
    assert!(surface.loading());
    assert_eq!(surface.composer_text(), "hi");
    let id = host.held()[0];
    surface.reply(host.release(id).expect("held open"));
    assert_eq!(surface.shown_rows(), rows(&["p", "q"]));
    assert!(!surface.loading());
    assert_eq!(surface.composer_text(), "hi");
}

/// The cache keeps the ten threads viewed before the open one.
pub fn the_cache_keeps_the_ten_threads_viewed_before_the_open_one(surface: &mut impl Surface) {
    for n in 1..=12 {
        let thread = format!("t{n}");
        open_answered(surface, &thread, &[thread.as_str()], "");
        surface.type_text(&format!("draft {thread}"));
    }
    let mut host = FakeHost::new();
    host.plan(RequestKind::Open, Plan::Hold);
    surface.open("t1");
    route_opens(surface, &mut host);
    assert!(surface.shown_rows().is_empty());
    assert!(surface.loading());
    assert_eq!(surface.composer_text(), "");
    surface.open("t3");
    route_opens(surface, &mut host);
    assert_eq!(surface.shown_rows(), rows(&["t3"]));
    assert!(!surface.loading());
    assert_eq!(surface.composer_text(), "draft t3");
}

/// A thread reopened while the host holds the open keeps its place among the recent threads.
pub fn a_reopened_thread_keeps_its_place_before_the_host_answers(surface: &mut impl Surface) {
    for n in 1..=11 {
        let thread = format!("t{n}");
        open_answered(surface, &thread, &[thread.as_str()], "");
    }
    let mut host = FakeHost::new();
    host.plan(RequestKind::Open, Plan::Hold);
    surface.open("t1");
    route_opens(surface, &mut host);
    assert_eq!(surface.shown_rows(), rows(&["t1"]));
    assert!(!surface.loading());
    open_answered(surface, "t12", &["t12"], "");
    surface.open("t1");
    route_opens(surface, &mut host);
    assert_eq!(surface.shown_rows(), rows(&["t1"]));
    assert!(!surface.loading());
    surface.open("t2");
    route_opens(surface, &mut host);
    assert!(surface.shown_rows().is_empty());
    assert!(surface.loading());
}

/// The button shows away from the bottom and says when new content arrived.
pub fn jump_button_shows_away_from_the_bottom_and_says_when_new_content_arrived(
    surface: &mut impl Surface,
) {
    start(surface);
    surface.view_at(300.0, true);
    assert_eq!(surface.jump_button(), JumpButton::Hidden, "following");
    surface.view_at(40.0, false);
    assert_eq!(surface.jump_button(), JumpButton::Hidden, "40 away");
    surface.view_at(41.0, false);
    assert_eq!(surface.jump_button(), JumpButton::Latest, "41 away");
    surface.host_update("t1", 3, &["d"]);
    assert_eq!(surface.jump_button(), JumpButton::NewActivity, "new row");
    surface.view_at(0.0, true);
    assert_eq!(surface.jump_button(), JumpButton::Hidden, "following again");
    surface.view_at(300.0, false);
    assert_eq!(
        surface.jump_button(),
        JumpButton::Latest,
        "away, nothing new"
    );
    surface.open("t2");
    surface.host_rows("t2", &["x", "y"]);
    surface.view_at(300.0, false);
    assert_eq!(surface.jump_button(), JumpButton::Latest, "another thread");
}

/// An own send brings the view to the bottom and follows again; a host row does not.
pub fn own_send_brings_the_view_to_the_bottom_and_follows_again(surface: &mut impl Surface) {
    start(surface);
    surface.view_at(500.0, false);
    assert_eq!(surface.jump_button(), JumpButton::Latest);
    surface.host_update("t1", 3, &["d"]);
    assert_eq!(surface.jump_button(), JumpButton::NewActivity);
    let before = surface.to_bottom_requests();
    surface.type_text("hello");
    surface.submit();
    assert_eq!(surface.to_bottom_requests(), before + 1, "asked once");
    assert_eq!(surface.jump_button(), JumpButton::Hidden);
    assert!(surface.follows());
    let after = surface.to_bottom_requests();
    surface.host_update("t1", 4, &["e"]);
    assert_eq!(
        surface.to_bottom_requests(),
        after,
        "a host row does not jump"
    );
}

fn shown(id: &str, mark: Mark, rolled_up: bool) -> ListRow {
    ListRow {
        id: id.to_owned(),
        mark,
        rolled_up,
    }
}

fn thread(id: &'static str) -> ListThread {
    ListThread {
        id,
        ..ListThread::default()
    }
}

fn member(id: &'static str, lead: &'static str) -> ListThread {
    ListThread {
        running: true,
        lead: Some(lead),
        ..thread(id)
    }
}

fn sorted_rows(surface: &mut impl Surface, threads: &[ListThread]) -> Vec<ListRow> {
    let mut found = surface.list_rows(threads);
    found.sort_by(|a, b| a.id.cmp(&b.id));
    found
}

/// Each row shows the first mark that applies to it and to the threads under it.
pub fn a_row_shows_the_first_mark_that_applies(surface: &mut impl Surface) {
    let threads = [
        ListThread {
            needs_you: true,
            running: true,
            ..thread("a")
        },
        ListThread {
            running: true,
            ready: true,
            ..thread("b")
        },
        ListThread {
            ready: true,
            failed: true,
            ..thread("c")
        },
        ListThread {
            failed: true,
            ..thread("d")
        },
        thread("e"),
        ListThread {
            failed: true,
            ..thread("f")
        },
        member("f1", "f"),
        ListThread {
            ready: true,
            ..thread("g")
        },
        member("g1", "g"),
    ];
    assert_eq!(
        sorted_rows(surface, &threads),
        [
            shown("a", Mark::Waiting, false),
            shown("b", Mark::Running, false),
            shown("c", Mark::Ready, false),
            shown("d", Mark::Failed, false),
            shown("e", Mark::None, false),
            shown("f", Mark::Running, true),
            shown("g", Mark::Ready, false),
        ]
    );
}

/// A task member is shown through its lead's row only.
pub fn a_task_member_has_no_row_of_its_own(surface: &mut impl Surface) {
    let rows = sorted_rows(surface, &[thread("lead"), member("worker", "lead")]);
    assert_eq!(rows, [shown("lead", Mark::Running, true)]);
}

/// A folded folder counts the rows that wait or run.
pub fn waiting_and_running_rows_count_as_active(surface: &mut impl Surface) {
    let threads = [
        ListThread {
            needs_you: true,
            ..thread("waits")
        },
        ListThread {
            running: true,
            ..thread("runs")
        },
        thread("lead"),
        member("worker", "lead"),
        ListThread {
            ready: true,
            ..thread("ready")
        },
        ListThread {
            failed: true,
            ..thread("failed")
        },
    ];
    assert_eq!(surface.list_active(&threads), 3);
}

/// A picked value shows until its answer, and a replaced pick's answer changes nothing.
pub fn newest_pick_shows_until_its_answer(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Pick, Plan::Hold);
    surface.open_at_level("t1", "low");
    let _ = surface.take_requests();
    surface.pick_level("medium");
    surface.pick_level("high");
    for request in surface.take_requests() {
        host.receive(request);
    }
    let held = host.held();
    assert_eq!(held.len(), 2, "both picks are sent");
    assert_eq!(surface.shown_level(), "high");
    surface.reply(host.refuse(held[0], "refused").expect("held pick"));
    assert_eq!(surface.shown_level(), "high");
    surface.reply(host.refuse(held[1], "refused").expect("held pick"));
    assert_eq!(surface.shown_level(), "low");
}

/// Makes one test per case, each with a fresh surface from `$make`.
#[macro_export]
macro_rules! client_core_suite {
    ($make:expr) => {
        #[test]
        fn suite_a_row_shows_the_first_mark_that_applies() {
            $crate::testing::suite::a_row_shows_the_first_mark_that_applies(&mut $make());
        }
        #[test]
        fn suite_a_task_member_has_no_row_of_its_own() {
            $crate::testing::suite::a_task_member_has_no_row_of_its_own(&mut $make());
        }
        #[test]
        fn suite_waiting_and_running_rows_count_as_active() {
            $crate::testing::suite::waiting_and_running_rows_count_as_active(&mut $make());
        }
        #[test]
        fn suite_newest_pick_shows_until_its_answer() {
            $crate::testing::suite::newest_pick_shows_until_its_answer(&mut $make());
        }
        #[test]
        fn suite_held_send_stays_pending_until_released() {
            $crate::testing::suite::held_send_stays_pending_until_released(&mut $make());
        }
        #[test]
        fn suite_delayed_send_ends_pending_after_the_delay() {
            $crate::testing::suite::delayed_send_ends_pending_after_the_delay(&mut $make());
        }
        #[test]
        fn suite_failed_send_ends_pending_with_the_surface_outcome() {
            $crate::testing::suite::failed_send_ends_pending_with_the_surface_outcome(&mut $make());
        }
        #[test]
        fn suite_a_sent_message_shows_once_in_every_order_of_updates() {
            $crate::testing::suite::a_sent_message_shows_once_in_every_order_of_updates(|| $make());
        }
        #[test]
        fn suite_retry_and_edit_of_a_failed_message() {
            $crate::testing::suite::retry_and_edit_of_a_failed_message(&mut $make());
        }
        #[test]
        fn suite_transcript_update_replaces_rows_from_the_changed_row() {
            $crate::testing::suite::transcript_update_replaces_rows_from_the_changed_row(
                &mut $make(),
            );
        }
        #[test]
        fn suite_transcript_rows_for_another_thread_are_dropped() {
            $crate::testing::suite::transcript_rows_for_another_thread_are_dropped(&mut $make());
        }
        #[test]
        fn suite_transcript_update_that_does_not_fit_asks_for_a_full_copy() {
            $crate::testing::suite::transcript_update_that_does_not_fit_asks_for_a_full_copy(
                &mut $make(),
            );
        }
        #[test]
        fn suite_held_full_copy_keeps_the_shown_rows_until_it_arrives() {
            $crate::testing::suite::held_full_copy_keeps_the_shown_rows_until_it_arrives(
                &mut $make(),
            );
        }
        #[test]
        fn suite_a_reopened_thread_keeps_its_place_before_the_host_answers() {
            $crate::testing::suite::a_reopened_thread_keeps_its_place_before_the_host_answers(
                &mut $make(),
            );
        }
        #[test]
        fn suite_held_open_shows_the_cached_rows_and_draft() {
            $crate::testing::suite::held_open_shows_the_cached_rows_and_draft(&mut $make());
        }
        #[test]
        fn suite_cold_open_shows_loading_and_keeps_typed_text() {
            $crate::testing::suite::cold_open_shows_loading_and_keeps_typed_text(&mut $make());
        }
        #[test]
        fn suite_the_cache_keeps_the_ten_threads_viewed_before_the_open_one() {
            $crate::testing::suite::the_cache_keeps_the_ten_threads_viewed_before_the_open_one(
                &mut $make(),
            );
        }
        #[test]
        fn suite_jump_button_shows_away_from_the_bottom_and_says_when_new_content_arrived() {
            $crate::testing::suite::jump_button_shows_away_from_the_bottom_and_says_when_new_content_arrived(
                &mut $make(),
            );
        }
        #[test]
        fn suite_own_send_brings_the_view_to_the_bottom_and_follows_again() {
            $crate::testing::suite::own_send_brings_the_view_to_the_bottom_and_follows_again(
                &mut $make(),
            );
        }
        #[test]
        fn suite_an_archived_thread_leaves_the_list_and_returns_when_the_host_refuses() {
            $crate::testing::suite::an_archived_thread_leaves_the_list_and_returns_when_the_host_refuses(&mut $make());
        }
        #[test]
        fn suite_a_thread_that_is_not_done_asks_before_it_archives() {
            $crate::testing::suite::a_thread_that_is_not_done_asks_before_it_archives(&mut $make());
        }
        #[test]
        fn suite_an_empty_or_unchanged_project_name_sends_nothing() {
            $crate::testing::suite::an_empty_or_unchanged_project_name_sends_nothing(&mut $make());
        }
        #[test]
        fn suite_stop_needs_a_running_thread_that_no_other_thread_leads() {
            $crate::testing::suite::stop_needs_a_running_thread_that_no_other_thread_leads(&mut $make());
        }
        #[test]
        fn suite_a_queue_change_shows_at_once_and_comes_back_when_it_fails() {
            $crate::testing::suite::a_queue_change_shows_at_once_and_comes_back_when_it_fails(
                &mut $make(),
            );
        }
        #[test]
        fn suite_a_card_answer_closes_the_card_and_never_blocks_the_next_one() {
            $crate::testing::suite::a_card_answer_closes_the_card_and_never_blocks_the_next_one(
                &mut $make(),
            );
        }
        #[test]
        fn suite_a_failed_card_answer_brings_back_the_card_or_keeps_the_text() {
            $crate::testing::suite::a_failed_card_answer_brings_back_the_card_or_keeps_the_text(
                &mut $make(),
            );
        }
        #[test]
        fn suite_a_stop_shows_until_its_run_ends() {
            $crate::testing::suite::a_stop_shows_until_its_run_ends(&mut $make());
        }
    };
}

fn requests_of(surface: &mut impl Surface, kind: RequestKind) -> Vec<Request> {
    surface
        .take_requests()
        .into_iter()
        .filter(|r| r.kind == kind)
        .collect()
}

fn done(id: &'static str) -> ListThread {
    ListThread {
        done: true,
        ..thread(id)
    }
}

/// An archived thread leaves the list at once, and returns when the host refuses.
pub fn an_archived_thread_leaves_the_list_and_returns_when_the_host_refuses(
    surface: &mut impl Surface,
) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Archive, Plan::Fail("desktop refused".into()));
    surface.list_rows(&[done("a"), done("b")]);
    let _ = surface.take_requests();
    assert_eq!(surface.press_archive("a"), None);
    assert_eq!(surface.listed(), rows(&["b"]));
    let asked = requests_of(surface, RequestKind::Archive);
    assert_eq!(asked.len(), 1, "one archive request");
    assert_eq!(asked[0].thread, "a");
    for request in asked {
        host.receive(request);
    }
    deliver(surface, host.advance(0));
    assert_eq!(surface.listed(), rows(&["a", "b"]));
}

/// A thread that is not done asks before it archives; a done one does not.
pub fn a_thread_that_is_not_done_asks_before_it_archives(surface: &mut impl Surface) {
    surface.list_rows(&[thread("a"), done("b")]);
    let _ = surface.take_requests();
    assert_eq!(surface.press_archive("b"), None);
    assert_eq!(requests_of(surface, RequestKind::Archive).len(), 1);
    assert_eq!(
        surface.press_archive("a").as_deref(),
        Some("Archive \"a\"? It is not done.")
    );
    assert!(requests_of(surface, RequestKind::Archive).is_empty());
    assert_eq!(surface.listed(), rows(&["a"]));
}

/// An empty or unchanged project name sends nothing.
pub fn an_empty_or_unchanged_project_name_sends_nothing(surface: &mut impl Surface) {
    surface.list_rows(&[thread("a")]);
    let _ = surface.take_requests();
    for typed in ["", "   ", "P", " P "] {
        surface.rename_project(typed);
        assert!(
            requests_of(surface, RequestKind::Rename).is_empty(),
            "{typed:?} is no change"
        );
    }
    surface.rename_project(" Q ");
    let asked = requests_of(surface, RequestKind::Rename);
    assert_eq!(asked.len(), 1);
    assert_eq!(asked[0].text.as_deref(), Some("Q"));
}

/// Stop is offered only on a running thread that no other thread leads.
pub fn stop_needs_a_running_thread_that_no_other_thread_leads(surface: &mut impl Surface) {
    let threads = [
        ListThread {
            running: true,
            ..thread("a")
        },
        thread("b"),
        member("c", "a"),
    ];
    assert!(surface.offers_stop(&threads, "a"), "a running thread");
    assert!(!surface.offers_stop(&threads, "b"), "an idle thread");
    assert!(!surface.offers_stop(&threads, "c"), "a task member");
}

/// Presses Stop and hands the request to the host, which holds it; returns its id.
fn stop_held(surface: &mut impl Surface, host: &mut FakeHost) -> u64 {
    surface.press_stop();
    let asked = requests_of(surface, RequestKind::Stop);
    assert_eq!(asked.len(), 1, "one stop request");
    let id = asked[0].id;
    host.receive(asked[0].clone());
    id
}

/// A stop shows until its run ends, and a failed one gives Stop back.
pub fn a_stop_shows_until_its_run_ends(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Stop, Plan::Hold);
    surface.open_running("t1");
    let _ = surface.take_requests();
    surface.press_stop();
    assert!(surface.stopping(), "right after the press");
    surface.press_stop();
    let asked = requests_of(surface, RequestKind::Stop);
    assert_eq!(asked.len(), 1, "one stop request");
    let first = asked[0].id;
    host.receive(asked[0].clone());

    surface.type_text("hello");
    surface.submit();
    assert_eq!(requests_of(surface, RequestKind::Send).len(), 1, "sends");
    assert!(surface.stopping());

    surface.reply(host.refuse(first, "refused").expect("held stop"));
    assert!(!surface.stopping(), "a failed stop");
    assert!(surface.stop_offered());

    let id = stop_held(surface, &mut host);
    surface.reply(host.release(id).expect("held stop"));
    assert!(surface.stopping(), "answered, still running");
    surface.set_running("t1", false);
    surface.set_running("t1", true);
    assert!(!surface.stopping(), "a new run");
    assert!(surface.stop_offered());

    let id = stop_held(surface, &mut host);
    surface.set_running("t1", false);
    surface.set_running("t1", true);
    assert!(!surface.stopping(), "a new run before the answer");
    surface.reply(host.release(id).expect("held stop"));
    assert!(!surface.stopping(), "a late answer");

    let id = stop_held(surface, &mut host);
    surface.reply(host.release(id).expect("held stop"));
    surface.pass(1999);
    assert!(surface.stopping(), "the hold lasts 2 seconds");
    surface.pass(1);
    assert!(!surface.stopping(), "the hold ran out");
    assert!(surface.stop_offered());
}

const THREE: [HostQueued; 3] = [
    HostQueued {
        id: "m-one",
        text: "one",
        attachments: 0,
        steering: false,
    },
    HostQueued {
        id: "m-two",
        text: "two",
        attachments: 0,
        steering: false,
    },
    HostQueued {
        id: "m-three",
        text: "three",
        attachments: 1,
        steering: false,
    },
];

fn queued(text: &str, attachments: u32) -> QueueRow {
    QueueRow {
        text: text.to_owned(),
        attachments,
        steering: false,
        error: None,
        actions: true,
    }
}

fn on_its_way(text: &str, attachments: u32, steering: bool) -> QueueRow {
    QueueRow {
        steering,
        actions: false,
        ..queued(text, attachments)
    }
}

fn failed(text: &str, attachments: u32, error: &str) -> QueueRow {
    QueueRow {
        error: Some(error.to_owned()),
        ..queued(text, attachments)
    }
}

/// A thread that runs and has its rows.
fn running(surface: &mut impl Surface) {
    start(surface);
    surface.set_running("t1", true);
}

/// Steers the first, deletes the second and sends a new text for the third, with the host holding
/// all three; returns their request ids. `before` are the rows at the start.
fn change_all_three(
    surface: &mut impl Surface,
    host: &mut FakeHost,
    before: [QueueRow; 3],
) -> [u64; 3] {
    let [_, two, three] = before;
    let mut ids = [0; 3];
    let _ = surface.take_requests();
    surface.press_steer("one");
    assert_eq!(
        surface.queue_rows(),
        [on_its_way("one", 0, true), two, three.clone()]
    );
    surface.press_delete("two");
    assert_eq!(surface.queue_rows(), [on_its_way("one", 0, true), three]);
    surface.press_edit_queued("three");
    assert_eq!(surface.composer_text(), "three");
    surface.type_text("three, edited");
    surface.submit();
    assert_eq!(
        surface.queue_rows(),
        [
            on_its_way("one", 0, true),
            on_its_way("three, edited", 1, false)
        ]
    );
    assert_eq!(surface.composer_text(), "draft");
    let asked = surface.take_requests();
    for (at, kind) in [
        RequestKind::Steer,
        RequestKind::Delete,
        RequestKind::QueuedEdit,
    ]
    .into_iter()
    .enumerate()
    {
        let of_kind: Vec<_> = asked.iter().filter(|r| r.kind == kind).collect();
        assert_eq!(of_kind.len(), 1, "one {kind:?} request: {asked:?}");
        ids[at] = of_kind[0].id;
        host.receive(of_kind[0].clone());
    }
    ids
}

/// Steer, Delete and Edit of queued messages show at once and come back when the host refuses.
pub fn a_queue_change_shows_at_once_and_comes_back_when_it_fails(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    for kind in [
        RequestKind::Steer,
        RequestKind::Delete,
        RequestKind::QueuedEdit,
    ] {
        host.plan(kind, Plan::Hold);
    }
    running(surface);
    surface.host_queue(&THREE);
    surface.type_text("draft");

    let [steer, delete, edit] = change_all_three(
        surface,
        &mut host,
        [queued("one", 0), queued("two", 0), queued("three", 1)],
    );
    surface.reply(host.refuse(steer, "no steer").expect("held steer"));
    surface.reply(host.refuse(delete, "no delete").expect("held delete"));
    surface.reply(host.refuse(edit, "no edit").expect("held edit"));
    let back = [
        failed("one", 0, "no steer"),
        failed("two", 0, "no delete"),
        failed("three", 1, "no edit"),
    ];
    assert_eq!(surface.queue_rows(), back);
    assert_eq!(surface.composer_text(), "three, edited\n\ndraft");

    surface.type_text("draft");
    let ids = change_all_three(surface, &mut host, back);
    for id in ids {
        surface.reply(host.release(id).expect("held change"));
    }
    let seen = surface.queue_rows();
    assert_eq!(seen.len(), 2, "{seen:?}");
    assert!(seen[0].steering && seen[0].error.is_none(), "{seen:?}");
    assert_eq!(
        (seen[1].text.as_str(), seen[1].attachments),
        ("three, edited", 1)
    );
    assert_eq!(surface.composer_text(), "draft");
    surface.host_queue(&[
        HostQueued {
            steering: true,
            ..THREE[0]
        },
        HostQueued {
            text: "three, edited",
            ..THREE[2]
        },
    ]);
    let seen = surface.queue_rows();
    assert_eq!(seen.len(), 2, "{seen:?}");
    assert!(seen[0].steering && seen[0].error.is_none(), "{seen:?}");
    assert_eq!(seen[1], queued("three, edited", 1));
    assert_eq!(surface.composer_text(), "draft");
}

/// The answer request the surface made, handed to the host.
fn answer_sent(surface: &mut impl Surface, host: &mut FakeHost) -> Request {
    let mut asked = requests_of(surface, RequestKind::CardAnswer);
    assert_eq!(asked.len(), 1, "one answer request");
    host.receive(asked[0].clone());
    asked.remove(0)
}

fn card(id: &str, ticked: Option<u32>) -> CardRow {
    CardRow {
        id: id.to_owned(),
        ticked,
    }
}

/// An answered card closes at once, and its answer blocks neither the next card nor its answer.
pub fn a_card_answer_closes_the_card_and_never_blocks_the_next_one(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::CardAnswer, Plan::Hold);
    running(surface);
    surface.host_cards(&["c1"]);
    let _ = surface.take_requests();
    surface.tick(0);
    surface.type_text("first");
    surface.submit();
    assert_eq!(surface.shown_card(), None);
    assert_eq!(surface.composer_text(), "");
    assert_eq!(surface.shows("first"), [Shows::Sending]);
    let first = answer_sent(surface, &mut host);
    assert_eq!(first.card.as_deref(), Some("c1"));

    surface.host_cards(&["c1", "c2"]);
    assert_eq!(surface.shown_card(), Some(card("c2", None)));
    surface.type_text("second");
    surface.submit();
    assert_eq!(surface.shown_card(), None);
    let second = answer_sent(surface, &mut host);
    assert_eq!(second.card.as_deref(), Some("c2"));
    assert_eq!(surface.shows("second"), [Shows::Sending]);

    surface.host_cards(&["c2"]);
    surface.host_lists_answer(&first);
    surface.reply(host.release(first.id).expect("held answer"));
    assert_eq!(surface.shows("first"), [Shows::Transcript]);
    assert_eq!(surface.shows("second"), [Shows::Sending]);
    assert_eq!(surface.shown_card(), None);
}

/// A failed answer brings back its card, or keeps its text when the card is gone.
pub fn a_failed_card_answer_brings_back_the_card_or_keeps_the_text(surface: &mut impl Surface) {
    let mut host = FakeHost::new();
    host.plan(RequestKind::CardAnswer, Plan::Hold);
    running(surface);
    surface.host_cards(&["c1"]);
    let _ = surface.take_requests();
    surface.tick(1);
    surface.type_text("answer");
    surface.submit();
    let sent = answer_sent(surface, &mut host);
    surface.type_text("typed");
    surface.reply(
        host.refuse(sent.id, "desktop refused")
            .expect("held answer"),
    );
    assert_eq!(surface.shown_card(), Some(card("c1", Some(1))));
    assert_eq!(surface.composer_text(), "answer\n\ntyped");
    assert_eq!(surface.answer_error().as_deref(), Some("desktop refused"));
    assert!(surface.shows("answer").is_empty());

    surface.submit();
    assert_eq!(surface.shown_card(), None);
    let again = answer_sent(surface, &mut host);
    assert_eq!(again.card.as_deref(), Some("c1"));
    assert_eq!(again.text.as_deref(), Some("answer\n\ntyped"));
    surface.host_cards(&[]);
    surface.reply(
        host.refuse(again.id, "Already answered")
            .expect("held answer"),
    );
    assert_eq!(surface.shown_card(), None);
    assert_eq!(
        surface.shows("answer\n\ntyped"),
        [Shows::Failed("Already answered".into())]
    );
    assert_eq!(surface.composer_text(), "");
}
