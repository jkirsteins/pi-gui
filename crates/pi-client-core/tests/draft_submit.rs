//! A send keeps a late host draft update from bringing the sent text back.

use pi_client_core::drafts::{DraftEffect, DraftSync, Target};

const SOURCES: [&str; 3] = ["persist", "state", "command"];

fn thread(session: &str) -> Target {
    Target {
        workspace: "ws".into(),
        session: session.into(),
    }
}

fn save_id(sync: &mut DraftSync) -> u32 {
    sync.timer_fired()
        .into_iter()
        .find_map(|effect| match effect {
            DraftEffect::Save(write) => Some(write.id),
            _ => None,
        })
        .expect("a save")
}

/// Thread `ws:a` with "sent text" typed and its debounced save on the way.
fn saving() -> (DraftSync, u32) {
    let mut sync = DraftSync::default();
    sync.set_selected(Some(thread("a")));
    sync.select("", 1, None);
    sync.edit("sent text");
    let id = save_id(&mut sync);
    (sync, id)
}

/// Thread `ws:a` after "sent text" was saved and sent.
fn sent() -> DraftSync {
    let (mut sync, id) = saving();
    sync.save_done(id, Some("sent text"), Some("ws:a"));
    sync.clear_for_submit(Vec::new());
    sync
}

#[test]
fn a_draft_save_from_before_a_send_does_not_bring_the_sent_text_back() {
    for source in SOURCES {
        for reply_first in [true, false] {
            let (mut sync, id) = saving();
            if reply_first {
                sync.save_done(id, Some("sent text"), Some("ws:a"));
            }
            sync.clear_for_submit(Vec::new());
            let late = sync.host_snapshot("sent text", 2, Some(source));
            if !reply_first {
                sync.save_done(id, Some("sent text"), Some("ws:a"));
            }
            assert_ne!(late.show.as_deref(), Some("sent text"), "{source}");
            assert_eq!(sync.text(), "", "{source}");
            sync.host_snapshot("", 2, Some(source));
            assert_eq!(sync.text(), "", "{source}");
        }
    }
}

#[test]
fn typing_after_a_send_lets_host_drafts_in_again() {
    let mut sync = sent();
    sync.edit("next");
    let id = save_id(&mut sync);
    sync.save_done(id, Some("next"), Some("ws:a"));
    sync.host_snapshot("sent text", 3, Some("persist"));
    assert_eq!(sync.text(), "sent text");
}

#[test]
fn the_guard_takes_only_the_sent_text_of_the_sending_thread() {
    let mut sync = sent();
    sync.set_selected(Some(thread("b")));
    sync.select("", 2, None);
    sync.host_snapshot("sent text", 3, Some("persist"));
    assert_eq!(sync.text(), "sent text");

    let mut sync = sent();
    sync.host_snapshot("sent text", 2, Some("extension-editor-text"));
    assert_eq!(sync.text(), "sent text");

    for source in SOURCES {
        let mut sync = sent();
        let outcome = sync.host_snapshot("different draft", 2, Some(source));
        assert_eq!(outcome.show.as_deref(), Some("different draft"), "{source}");
        assert_eq!(sync.text(), "different draft", "{source}");
    }
}

#[test]
fn an_echo_of_the_sent_text_still_ends_an_open_of_the_sending_thread() {
    let mut sync = sent();
    sync.set_selected(Some(thread("b")));
    sync.select("", 3, Some("selection"));
    sync.set_selected(Some(thread("a")));
    sync.select("", u64::from(u32::MAX), Some("pending-selection"));
    assert!(sync.awaits_host());
    sync.host_snapshot("sent text", 4, Some("state"));
    assert_eq!(sync.text(), "");
    assert!(!sync.awaits_host());
    sync.host_snapshot("", 4, Some("state"));
    sync.edit("next");
    assert!(
        sync.timer_fired()
            .iter()
            .any(|effect| matches!(effect, DraftEffect::Save(_)))
    );
}

#[test]
fn a_late_draft_of_any_pending_send_does_not_come_back() {
    let (mut sync, id) = saving();
    sync.clear_for_submit(Vec::new());
    sync.edit("second");
    sync.clear_for_submit(vec!["sent text".into()]);
    sync.save_done(id, Some("sent text"), Some("ws:a"));
    let late = sync.host_snapshot("sent text", 7, Some("persist"));
    assert_ne!(late.show.as_deref(), Some("sent text"));
    assert_eq!(sync.text(), "");
}
