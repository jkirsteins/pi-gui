//! The window core's draft across selections main answers late, never or out of order.

use pi_client_wasm::{DesktopClient, DesktopEffect, Out};

type Client = DesktopClient<u32, (), ()>;

const WS: &str = "ws";
const MAX: u32 = u32::MAX;

fn client() -> Client {
    DesktopClient::new()
}

fn select(
    client: &mut Client,
    session: &str,
    draft: &str,
    nonce: u32,
    source: &str,
) -> Option<Out> {
    client.draft_select(Some((WS, session)), draft, nonce, Some(source))
}

fn opening(client: &mut Client, session: &str) {
    select(client, session, "", MAX, "pending-selection");
}

fn saves(out: &Out) -> Vec<(String, String)> {
    out.effects
        .iter()
        .filter_map(|effect| match effect {
            DesktopEffect::SaveDraft {
                draft, session_id, ..
            } => Some((session_id.clone(), draft.clone())),
            _ => None,
        })
        .collect()
}

fn timer_saves(client: &mut Client) -> Vec<(String, String)> {
    saves(&client.draft_timer_fired())
}

#[test]
fn typing_during_a_left_open_is_kept_and_saved() {
    let mut client = client();
    select(&mut client, "A", "old A", 1, "selection");
    opening(&mut client, "B");
    client.draft_edit("typed");
    opening(&mut client, "A");
    opening(&mut client, "B");
    assert_eq!(client.draft_text(), "typed");

    let answered = client.draft_host_snapshot("saved B", 2, Some("selection"));
    assert_eq!(answered.show.as_deref(), Some("saved B\ntyped"));
    assert!(
        answered
            .effects
            .contains(&DesktopEffect::ArmDraftTimer { ms: 350 }),
        "the merged text is saved: {:?}",
        answered.effects
    );
    assert_eq!(
        timer_saves(&mut client),
        vec![("B".to_owned(), "saved B\ntyped".to_owned())]
    );
}

#[test]
fn a_reopen_while_a_save_is_in_flight_keeps_the_newer_text() {
    let mut client = client();
    select(&mut client, "A", "old A", 1, "selection");
    client.draft_edit("unsaved A");
    let leaving = select(&mut client, "B", "", MAX, "pending-selection").expect("a switch");
    assert_eq!(
        saves(&leaving),
        vec![("A".to_owned(), "unsaved A".to_owned())],
        "leaving sends the save"
    );
    opening(&mut client, "A");
    assert_eq!(client.draft_text(), "unsaved A");

    let answered = client.draft_host_snapshot("old A", 2, Some("selection"));
    assert_eq!(answered.show, None, "the text stays");
    assert_eq!(client.draft_text(), "unsaved A");
    assert!(
        saves(&answered).is_empty(),
        "no second save: {:?}",
        answered.effects
    );
    assert!(
        !answered
            .effects
            .contains(&DesktopEffect::ArmDraftTimer { ms: 350 }),
        "no timer for a second save: {:?}",
        answered.effects
    );
}

#[test]
fn a_left_open_is_resolved_by_its_own_answer() {
    let mut client = client();
    select(&mut client, "A", "old A", 1, "selection");
    opening(&mut client, "B");
    client.draft_edit("typed");
    opening(&mut client, "A");
    assert_eq!(client.draft_text(), "old A");

    client.draft_open_answered(WS, "B", Some(WS), Some("B"), "saved B");
    let next = client.draft_flush();
    assert_eq!(
        saves(&next),
        vec![("B".to_owned(), "saved B\ntyped".to_owned())]
    );
    assert_eq!(
        client.draft_text(),
        "old A",
        "the composer still shows Alpha"
    );
}

#[test]
fn actions_wait_for_the_pending_selection() {
    let mut client = client();
    select(&mut client, "A", "", 1, "selection");
    assert_eq!(
        client.action_target(Some(WS), Some("A")),
        Some((WS.to_owned(), "A".to_owned()))
    );
    opening(&mut client, "B");
    assert_eq!(client.action_target(Some(WS), Some("B")), None);
    client.draft_host_snapshot("", 2, Some("selection"));
    assert_eq!(
        client.action_target(Some(WS), Some("B")),
        Some((WS.to_owned(), "B".to_owned()))
    );
    assert_eq!(client.action_target(None, Some("B")), None);
}

#[test]
fn a_failed_selection_keeps_the_newer_text() {
    let mut client = client();
    select(&mut client, "A", "old A", 1, "selection");
    client.draft_edit("unsaved A");
    opening(&mut client, "B");
    // The Bravo selection fails: the window shows Alpha again with main's draft.
    let back = select(&mut client, "A", "old A", 1, "selection").expect("a switch");
    assert_eq!(back.show.as_deref(), Some("unsaved A"));
    assert_eq!(client.draft_text(), "unsaved A");
}

#[test]
fn a_save_answered_for_another_thread_counts_as_saved() {
    let mut client = client();
    select(&mut client, "A", "", 1, "selection");
    client.draft_edit("A was saved");
    let leaving = select(&mut client, "B", "", MAX, "pending-selection").expect("a switch");
    let write = leaving
        .effects
        .iter()
        .find_map(|effect| match effect {
            DesktopEffect::SaveDraft { write, .. } => Some(*write),
            _ => None,
        })
        .expect("leaving saves Alpha");
    client.draft_host_snapshot("", 2, Some("selection"));
    // Main answers the save with the state of the window's current thread, Bravo.
    client.draft_save_done(write, Some(""), Some((WS, "B")));
    // Another window clears Alpha's draft; the window opens Alpha again.
    opening(&mut client, "A");
    let answered = client.draft_host_snapshot("", 3, Some("selection"));
    assert_eq!(client.draft_text(), "");
    assert!(
        !answered
            .effects
            .contains(&DesktopEffect::ArmDraftTimer { ms: 350 }),
        "no save is armed: {:?}",
        answered.effects
    );
}

#[test]
fn a_save_confirmed_during_a_reopen_counts_as_saved() {
    let mut client = client();
    select(&mut client, "A", "", 1, "selection");
    client.draft_edit("A was saved");
    let leaving = select(&mut client, "B", "B composer", 2, "selection").expect("a switch");
    let write = leaving
        .effects
        .iter()
        .find_map(|effect| match effect {
            DesktopEffect::SaveDraft { write, .. } => Some(*write),
            _ => None,
        })
        .expect("leaving saves Alpha");
    opening(&mut client, "A");
    // The save ends while Alpha opens; main's answer holds Bravo's state.
    client.draft_save_done(write, Some("B composer"), Some((WS, "B")));
    // Another window cleared Alpha's draft before main answers the Alpha selection.
    let answered = client.draft_host_snapshot("", 3, Some("selection"));
    assert_eq!(client.draft_text(), "");
    assert!(
        !answered
            .effects
            .contains(&DesktopEffect::ArmDraftTimer { ms: 350 }),
        "no save is armed: {:?}",
        answered.effects
    );
}
