//! Tests for the draft of a thread that is opening.

use pi_client_core::drafts::{DraftEffect, DraftSync, Target};

fn target(session: &str) -> Target {
    Target {
        workspace: "ws".into(),
        session: session.into(),
    }
}

fn opening(sync: &mut DraftSync, session: &str, nonce: u64) {
    sync.set_selected(Some(target(session)));
    sync.select("", nonce, Some("pending-selection"));
}

#[test]
fn text_typed_while_a_thread_opens_is_not_saved_before_the_host_answers_and_gets_the_host_draft_in_front()
 {
    let mut sync = DraftSync::default();
    opening(&mut sync, "A", 1);
    sync.host_snapshot("", 2, Some("selection"));
    opening(&mut sync, "B", 3);
    let typed = sync.edit("typed");
    assert!(
        typed.effects.is_empty(),
        "no save is armed before the host answers: {:?}",
        typed.effects
    );
    let answered = sync.host_snapshot("saved", 4, Some("selection"));
    assert_eq!(answered.show.as_deref(), Some("saved\ntyped"));
    assert!(
        answered
            .effects
            .contains(&DraftEffect::ArmTimer { ms: 350 }),
        "the merged text is saved: {:?}",
        answered.effects
    );
}

#[test]
fn a_thread_that_opens_shows_its_last_text_and_takes_the_host_draft_when_nothing_was_typed() {
    let mut sync = DraftSync::default();
    opening(&mut sync, "A", 1);
    sync.host_snapshot("", 2, Some("selection"));
    sync.edit("alpha draft");
    sync.set_selected(Some(target("B")));
    let left = sync
        .select("", 3, Some("pending-selection"))
        .expect("a switch");
    let Some(DraftEffect::Save(write)) = left
        .effects
        .iter()
        .find(|effect| matches!(effect, DraftEffect::Save(_)))
    else {
        panic!("leaving saves the draft: {:?}", left.effects);
    };
    sync.save_done(write.id, Some("alpha draft"), Some("ws:A"));
    sync.host_snapshot("bravo", 4, Some("selection"));
    sync.set_selected(Some(target("A")));
    let shown = sync
        .select("", 6, Some("pending-selection"))
        .expect("a switch");
    assert_eq!(shown.show.as_deref(), Some("alpha draft"));
    let answered = sync.host_snapshot("newer", 7, Some("selection"));
    assert_eq!(answered.show.as_deref(), Some("newer"));
}
