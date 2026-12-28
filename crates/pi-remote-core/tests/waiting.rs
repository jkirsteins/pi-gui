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

const NOT_CONFIRMED: &str = "Not confirmed: the connection was lost.";

fn with_message_id(id: &str, in_queue: bool) -> Message {
    let mut said = entry(0, EntryKind::User, "one", false);
    said.message_id = Some(id.into());
    let entries = if in_queue { Vec::new() } else { vec![said] };
    let Message::StateSnapshot(mut snapshot) = snapshot(
        0,
        vec![project("p", "P")],
        threads(ThreadStatus::Idle),
        Some(page("t", 0, entries)),
    ) else {
        unreachable!()
    };
    if in_queue {
        snapshot.queue = vec![QueuedMessage {
            id: id.into(),
            text: "one".into(),
            attachments: 0,
            can_steer: false,
            can_edit: false,
        }];
    }
    Message::StateSnapshot(snapshot)
}

#[test]
fn an_unanswered_message_goes_out_again_with_its_id() {
    for in_queue in [false, true] {
        let (mut shell, mut desktop) = online();
        send(&mut shell, "one");
        let a = sends(&shell, &mut desktop)[0].0.clone();
        shell.closed(1006);
        assert_eq!(
            waiting(&shell),
            [row("one", "Not confirmed. Checks when connected", false)]
        );
        let c = composer(&shell);
        assert_eq!((c.draft.as_str(), c.error, c.pending), ("", None, false));

        send(&mut shell, "two");
        reconnect(&mut shell, &mut desktop);
        shell.deliver(&mut desktop, &with_message_id(&a, in_queue));
        assert_eq!(waiting(&shell), [waits("two")]);
        let again = sends(&shell, &mut desktop);
        assert_eq!(again, [(a.clone(), "t".into(), "one".into())]);
        answer(&mut shell, &mut desktop, &a, true, None);
        let next = sends(&shell, &mut desktop);
        assert_eq!(next.len(), 1);
        assert_eq!(next[0].2, "two");
    }

    let (mut shell, mut desktop) = online_version(15);
    send(&mut shell, "one");
    assert_eq!(sends(&shell, &mut desktop).len(), 1);
    shell.closed(1006);
    assert!(waiting(&shell).is_empty());
    let c = composer(&shell);
    assert_eq!(c.draft, "one");
    assert_eq!(c.error.as_deref(), Some(NOT_CONFIRMED));
    reconnect(&mut shell, &mut desktop);
    shell.deliver(&mut desktop, &snap(threads(ThreadStatus::Idle)));
    assert!(sends(&shell, &mut desktop).is_empty());
}

const OPEN_QUESTION: &str = "Not sent: the thread has an open question.";

fn asking(needs_u: bool, card_in_t: bool, t_listed: bool) -> Message {
    let mut list = threads(ThreadStatus::Idle);
    list[1].needs_you = needs_u;
    if !t_listed {
        list.remove(0);
    }
    let Message::StateSnapshot(mut snapshot) = snapshot(0, vec![project("p", "P")], list, None)
    else {
        unreachable!()
    };
    if card_in_t {
        snapshot.cards = vec![Card {
            id: "card".into(),
            thread: "t".into(),
            subtask: None,
            from: None,
            heading: "Which?".into(),
            options: vec!["A".into()],
            close: CardClose::Dismiss,
        }];
    }
    Message::StateSnapshot(snapshot)
}

/// "one" waits in T, "two" in U and "three" in V; T is open, and the phone has reconnected.
fn three_waiting() -> (Shell, FakeDesktop) {
    let (mut shell, mut desktop) = online();
    shell.closed(1006);
    for (thread, text) in [("v", "three"), ("u", "two"), ("t", "one")] {
        open(&mut shell, &mut desktop, thread);
        send(&mut shell, text);
    }
    reconnect(&mut shell, &mut desktop);
    desktop.read(&shell);
    (shell, desktop)
}

#[test]
fn a_waiting_message_is_kept_with_its_reason_when_the_thread_cannot_take_it() {
    let (mut shell, mut desktop) = three_waiting();
    shell.deliver(&mut desktop, &asking(true, true, true));
    let sent = sends(&shell, &mut desktop);
    assert_eq!(sent.len(), 1, "{sent:?}");
    assert_eq!((sent[0].1.as_str(), sent[0].2.as_str()), ("v", "three"));
    let c = composer(&shell);
    assert_eq!(
        (c.draft.as_str(), c.error.as_deref()),
        ("one", Some(OPEN_QUESTION))
    );
    assert!(shell.view().thread.unwrap().card.is_some());
    answer(
        &mut shell,
        &mut desktop,
        &sent[0].0,
        false,
        Some("This thread is read-only."),
    );
    for (thread, text, error) in [
        ("u", "two", OPEN_QUESTION),
        ("v", "three", "This thread is read-only."),
    ] {
        open(&mut shell, &mut desktop, thread);
        let c = composer(&shell);
        assert_eq!((c.draft.as_str(), c.error.as_deref()), (text, Some(error)));
        assert!(waiting(&shell).is_empty());
    }
    open(&mut shell, &mut desktop, "t");
    assert!(waiting(&shell).is_empty());

    for listed_after in [None, Some(2000)] {
        let (mut shell, mut desktop) = online();
        shell.closed(1006);
        send(&mut shell, "one");
        reconnect(&mut shell, &mut desktop);
        desktop.read(&shell);
        shell.deliver(&mut desktop, &asking(false, false, false));
        assert!(sends(&shell, &mut desktop).is_empty());
        if let Some(ms) = listed_after {
            shell.advance(ms);
            assert!(sends(&shell, &mut desktop).is_empty());
            let mut listed = change(1, 0);
            listed.threads = vec![thread("t", "p", "T", ThreadStatus::Idle)];
            shell.deliver(&mut desktop, &Message::StateChange(listed));
        } else {
            shell.advance(4999);
            assert!(sends(&shell, &mut desktop).is_empty());
            shell.advance(1);
        }
        let sent = sends(&shell, &mut desktop);
        assert_eq!(sent.len(), 1, "{listed_after:?}");
        assert_eq!(sent[0].2, "one");
        shell.advance(10_000);
        assert!(sends(&shell, &mut desktop).is_empty());
    }

    let (mut shell, mut desktop) = online();
    shell.deliver(&mut desktop, &asking(false, true, true));
    shell.closed(1006);
    assert!(!composer(&shell).can_send);
    shell.send(Event::EditDraft {
        thread: "t".into(),
        text: "text".into(),
    });
    send(&mut shell, "text");
    assert_eq!(composer(&shell).draft, "text");
    assert!(waiting(&shell).is_empty());
    reconnect(&mut shell, &mut desktop);
    desktop.read(&shell);
    shell.deliver(&mut desktop, &asking(false, true, true));
    let after = desktop.read(&shell);
    assert!(
        after.iter().all(|m| !matches!(m, Message::Command { .. })),
        "{after:?}"
    );
}
