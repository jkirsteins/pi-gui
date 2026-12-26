//! Tests for the Unpair event and the protocol fields of the view.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn assert_pairing_screen(shell: &Shell) {
    let view = shell.view();
    assert_eq!(view.connection, ConnectionView::Unpaired);
    assert_eq!(view.screen, ScreenView::Pairing { busy: false });
    assert_eq!(view.pairing_error, None);
    assert!(view.projects.is_empty());
    assert!(view.thread.is_none());
}

#[test]
fn unpair_forgets_the_pairing_and_ends_the_demo() {
    // Paired and online.
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("t", "p", "T", ThreadStatus::Idle)],
            Some(page(
                "t",
                0,
                vec![entry(0, EntryKind::User, "hello", false)],
            )),
        ),
    );
    assert!(!shell.view().projects.is_empty());
    let (closes, connects) = (shell.log.closes.len(), shell.log.connects.len());
    shell.send(Event::Unpair);
    assert_pairing_screen(&shell);
    assert_eq!(shell.log.stores.last(), Some(&StoreOperation::Delete));
    assert_eq!(shell.store, None);
    assert_eq!(shell.log.closes.len(), closes + 1);
    shell.advance(600_000);
    shell.send(Event::Foreground);
    shell.advance(600_000);
    assert_eq!(shell.log.connects.len(), connects, "no new socket");

    // Paired and reconnecting.
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.closed(1006);
    assert!(matches!(shell.state(), ConnectionView::Reconnecting { .. }));
    let connects = shell.log.connects.len();
    shell.send(Event::Unpair);
    assert_pairing_screen(&shell);
    assert_eq!(shell.store, None);
    assert_eq!(shell.log.stores.last(), Some(&StoreOperation::Delete));
    shell.advance(600_000);
    shell.send(Event::Foreground);
    assert_eq!(shell.log.connects.len(), connects);

    // The demo.
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::StartDemo);
    assert!(!shell.view().projects.is_empty());
    let stores = shell.log.stores.len();
    shell.send(Event::Unpair);
    assert_pairing_screen(&shell);
    assert_eq!(shell.log.stores.len(), stores, "no store operation");
    shell.advance(5_000);
    assert!(shell.view().projects.is_empty());

    // Unpaired.
    let mut shell = Shell::new();
    shell.send(Event::Start);
    let (stores, connects, closes) = (
        shell.log.stores.len(),
        shell.log.connects.len(),
        shell.log.closes.len(),
    );
    let (timers, randoms, texts) = (
        shell.log.timers.len(),
        shell.log.randoms.len(),
        shell.log.texts.len(),
    );
    shell.send(Event::Unpair);
    assert_eq!(shell.log.stores.len(), stores);
    assert_eq!(shell.log.connects.len(), connects);
    assert_eq!(shell.log.closes.len(), closes);
    assert_eq!(shell.log.timers.len(), timers);
    assert_eq!(shell.log.randoms.len(), randoms);
    assert_eq!(shell.log.texts.len(), texts);
}

#[test]
fn protocol_versions_and_the_session_version_show_in_the_view() {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    let view = shell.view();
    assert_eq!(
        view.protocol_versions,
        VersionView {
            min: SUPPORTED_VERSIONS.min.into(),
            max: SUPPORTED_VERSIONS.max.into(),
        }
    );
    assert_eq!(view.session_version, None);

    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let version = shell.view().session_version.expect("online has a version");
    assert!(
        (u32::from(SUPPORTED_VERSIONS.min)..=u32::from(SUPPORTED_VERSIONS.max)).contains(&version)
    );

    shell.closed(1006);
    assert_eq!(shell.view().session_version, None);
}
