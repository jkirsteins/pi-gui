//! The suite every surface runs against the fake host.

#![allow(
    clippy::missing_panics_doc,
    reason = "every case is a test: it panics when the surface is wrong"
)]

use super::host::{FakeHost, Plan, Reply, Request, RequestKind};
use crate::viewport::JumpButton;

/// A surface under test: the phone core or the window core, driven through the same moves.
pub trait Surface {
    /// Opens a thread.
    fn open(&mut self, thread: &str);
    /// The host publishes a whole transcript of `thread`.
    fn host_rows(&mut self, thread: &str, rows: &[&str]);
    /// The host replaces the rows of `thread` from row `from` on with `rows`.
    fn host_update(&mut self, thread: &str, from: usize, rows: &[&str]);
    /// The host adds the row "late" and publishes a change that does not fit what is held.
    fn host_misfit_update(&mut self, thread: &str);
    /// The rows shown for the open thread.
    fn shown_rows(&self) -> Vec<String>;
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
    /// Checks today's outcome of a failed send on this surface.
    fn assert_failed_send(&self, text: &str, error: &str);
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
    surface.assert_failed_send("hello", "desktop refused");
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

/// Makes one test per case, each with a fresh surface from `$make`.
#[macro_export]
macro_rules! client_core_suite {
    ($make:expr) => {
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
    };
}
