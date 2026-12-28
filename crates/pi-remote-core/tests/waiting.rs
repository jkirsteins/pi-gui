//! Tests for the messages that wait while the phone has no connection.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn threads(t: ThreadStatus) -> Vec<ThreadSummary> {
    vec![
        thread("t", "p", "T", t),
        thread("u", "p", "U", ThreadStatus::Idle),
        thread("v", "p", "V", ThreadStatus::Idle),
    ]
}

fn snap(threads: Vec<ThreadSummary>) -> Message {
    snapshot(0, vec![project("p", "P")], threads, None)
}

/// An online phone on a version `max` session with the idle thread T open.
fn online_version(max: u16) -> (Shell, FakeDesktop) {
    let mut desktop = FakeDesktop::new();
    desktop.versions = VersionRange { min: 1, max };
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &snap(threads(ThreadStatus::Idle)));
    open(&mut shell, &mut desktop, "t");
    (shell, desktop)
}

fn online() -> (Shell, FakeDesktop) {
    online_version(SUPPORTED_VERSIONS.max)
}

fn open(shell: &mut Shell, desktop: &mut FakeDesktop, thread: &str) {
    shell.send(Event::OpenThread {
        thread: thread.into(),
    });
    if desktop.session.is_some() && !shell.view().stale {
        desktop.read(shell);
    }
}

fn send(shell: &mut Shell, text: &str) {
    shell.send(Event::Send { text: text.into() });
}

fn composer(shell: &Shell) -> ComposerView {
    shell.view().thread.expect("a thread is open").composer
}

/// The waiting rows of the open thread as (text, label, can cancel).
fn waiting(shell: &Shell) -> Vec<(String, String, bool)> {
    shell
        .view()
        .thread
        .expect("a thread is open")
        .waiting
        .into_iter()
        .map(|w| (w.text, w.label, w.can_cancel))
        .collect()
}

fn row(text: &str, label: &str, can_cancel: bool) -> (String, String, bool) {
    (text.into(), label.into(), can_cancel)
}

fn waits(text: &str) -> (String, String, bool) {
    row(text, "Sends when connected", true)
}

/// Reconnects after a loss, up to the accepted handshake.
fn reconnect(shell: &mut Shell, desktop: &mut FakeDesktop) {
    shell.advance(500);
    assert_eq!(shell.connect_and_handshake(desktop), Ok(false));
}

/// The `send` commands among the frames read, as (id, thread, text).
fn sends(shell: &Shell, desktop: &mut FakeDesktop) -> Vec<(String, String, String)> {
    desktop
        .read(shell)
        .into_iter()
        .filter_map(|m| match m {
            Message::Command {
                id,
                thread,
                action: ThreadAction::Send { text, .. },
            } => Some((id, thread, text)),
            Message::Command { action, .. } => panic!("expected a send, got {action:?}"),
            _ => None,
        })
        .collect()
}

fn answer(shell: &mut Shell, desktop: &mut FakeDesktop, id: &str, ok: bool, error: Option<&str>) {
    shell.deliver(
        desktop,
        &Message::CommandResult {
            id: id.into(),
            ok,
            error: error.map(str::to_owned),
            thread: None,
            run: None,
        },
    );
}

#[test]
fn messages_sent_while_reconnecting_go_out_in_order_once_each() {
    let (mut shell, mut desktop) = online();
    shell.closed(1006);
    send(&mut shell, "one");
    send(&mut shell, "two");
    send(&mut shell, "four");
    assert_eq!(waiting(&shell), [waits("one"), waits("two"), waits("four")]);
    let four = shell.view().thread.unwrap().waiting[2].id.clone();
    shell.send(Event::CancelWaiting { id: four });
    open(&mut shell, &mut desktop, "u");
    send(&mut shell, "three");
    let frames = shell.log.binaries.len();
    assert_eq!(waiting(&shell), [waits("three")]);
    assert_eq!(composer(&shell).draft, "");
    assert_eq!(composer(&shell).error, None);
    assert!(!composer(&shell).pending);
    open(&mut shell, &mut desktop, "t");
    assert_eq!(waiting(&shell), [waits("one"), waits("two")]);
    assert_eq!(composer(&shell).draft, "");
    assert_eq!(composer(&shell).error, None);
    assert_eq!(shell.log.binaries.len(), frames, "no frame goes out");
    open(&mut shell, &mut desktop, "u");

    reconnect(&mut shell, &mut desktop);
    assert!(
        sends(&shell, &mut desktop).is_empty(),
        "not before the snapshot"
    );
    shell.deliver(&mut desktop, &snap(threads(ThreadStatus::Running)));
    let first = sends(&shell, &mut desktop);
    assert_eq!(first.len(), 2, "{first:?}");
    assert_eq!((first[0].1.as_str(), first[0].2.as_str()), ("t", "one"));
    assert_eq!((first[1].1.as_str(), first[1].2.as_str()), ("u", "three"));
    assert_ne!(first[0].0, first[1].0);

    open(&mut shell, &mut desktop, "t");
    assert_eq!(
        waiting(&shell),
        [row("one", "Sending", false), waits("two")]
    );
    shell.send(Event::Queue {
        text: "five".into(),
    });
    assert!(sends(&shell, &mut desktop).is_empty());
    answer(&mut shell, &mut desktop, &first[0].0, true, None);
    answer(&mut shell, &mut desktop, &first[1].0, true, None);
    let second = sends(&shell, &mut desktop);
    assert_eq!(second.len(), 1, "{second:?}");
    assert_eq!(second[0].2, "two");
    answer(&mut shell, &mut desktop, &second[0].0, true, None);
    let third = sends(&shell, &mut desktop);
    assert_eq!(third.len(), 1, "{third:?}");
    assert_eq!(third[0].2, "five");
    answer(&mut shell, &mut desktop, &third[0].0, true, None);

    assert!(waiting(&shell).is_empty());
    open(&mut shell, &mut desktop, "u");
    assert!(waiting(&shell).is_empty());
    shell.closed(1006);
    reconnect(&mut shell, &mut desktop);
    shell.deliver(&mut desktop, &snap(threads(ThreadStatus::Idle)));
    assert!(sends(&shell, &mut desktop).is_empty());
}
