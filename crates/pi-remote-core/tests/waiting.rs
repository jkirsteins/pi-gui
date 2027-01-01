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

fn waiting_id(shell: &Shell) -> String {
    shell.view().thread.expect("a thread is open").waiting[0]
        .id
        .clone()
}

/// The failed rows of the open thread as (text, reason).
fn failed(shell: &Shell) -> Vec<(String, String)> {
    shell
        .view()
        .thread
        .expect("a thread is open")
        .failed
        .into_iter()
        .map(|m| (m.text, m.reason))
        .collect()
}

fn failed_row(text: &str, reason: &str) -> (String, String) {
    (text.into(), reason.into())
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
    let third = desktop.read(&shell);
    let [Message::Command { id, action, .. }] = third.as_slice() else {
        panic!("expected one command, got {third:?}");
    };
    assert!(
        matches!(action, ThreadAction::Queue { text, .. } if text == "five"),
        "{action:?}"
    );
    answer(&mut shell, &mut desktop, id, true, None);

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
            steering: false,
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
    assert_eq!((c.draft.as_str(), c.error), ("", None));
    assert_eq!(failed(&shell), [failed_row("one", NOT_CONFIRMED)]);
    reconnect(&mut shell, &mut desktop);
    shell.deliver(&mut desktop, &snap(threads(ThreadStatus::Idle)));
    assert!(sends(&shell, &mut desktop).is_empty());

    // a message read back after a restart never goes to an older desktop
    for first_version in [15, 16] {
        let (mut shell, mut desktop) = online_version(first_version);
        shell.closed(1006);
        send(&mut shell, "one");
        assert_eq!(saved(&shell), Some(texts(&["one"])));
        shell.fail_waiting_writes = true;
        reconnect(&mut shell, &mut desktop);
        desktop.read(&shell);
        shell.deliver(&mut desktop, &snap(threads(ThreadStatus::Idle)));
        let sent = sends(&shell, &mut desktop);
        assert_eq!(sent.len(), 1, "{first_version}: {sent:?}");
        assert_eq!(sent[0].2, "one");

        let mut desktop = desktop.restarted();
        desktop.versions = VersionRange { min: 1, max: 15 };
        let mut shell = relaunch(&shell);
        connect(&mut shell, &mut desktop);
        let again = sends(&shell, &mut desktop);
        assert!(again.is_empty(), "{first_version}: {again:?}");
        open(&mut shell, &mut desktop, "t");
        assert_eq!(
            failed(&shell),
            [failed_row("one", NOT_CONFIRMED)],
            "{first_version}"
        );
    }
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

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn a_waiting_message_is_kept_with_its_reason_when_the_thread_cannot_take_it() {
    let (mut shell, mut desktop) = three_waiting();
    shell.deliver(&mut desktop, &asking(true, true, true));
    let sent = sends(&shell, &mut desktop);
    assert_eq!(sent.len(), 1, "{sent:?}");
    assert_eq!((sent[0].1.as_str(), sent[0].2.as_str()), ("v", "three"));
    assert_eq!(failed(&shell), [failed_row("one", OPEN_QUESTION)]);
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
        assert_eq!(failed(&shell), [failed_row(text, error)]);
        let c = composer(&shell);
        assert_eq!((c.draft.as_str(), c.error), ("", None));
        assert!(waiting(&shell).is_empty());
    }
    open(&mut shell, &mut desktop, "t");
    assert!(waiting(&shell).is_empty());

    for listed_after in [2000, 6000] {
        let (mut shell, mut desktop) = online();
        shell.closed(1006);
        send(&mut shell, "one");
        reconnect(&mut shell, &mut desktop);
        desktop.read(&shell);
        shell.deliver(&mut desktop, &asking(false, false, false));
        assert!(sends(&shell, &mut desktop).is_empty());
        shell.advance(listed_after);
        let early = sends(&shell, &mut desktop);
        assert!(early.is_empty(), "{early:?}");
        let mut listed = change(1, 0);
        listed.threads = vec![thread("t", "p", "T", ThreadStatus::Idle)];
        shell.deliver(&mut desktop, &Message::StateChange(listed));
        let sent = sends(&shell, &mut desktop);
        shell.advance(10_000);
        assert!(sends(&shell, &mut desktop).is_empty());
        if listed_after == 2000 {
            assert_eq!(sent.len(), 1, "{sent:?}");
            assert_eq!(sent[0].2, "one");
        } else {
            assert!(sent.is_empty(), "{sent:?}");
            assert_eq!(
                failed(&shell),
                [failed_row(
                    "one",
                    "Not sent: the desktop does not list the thread."
                )]
            );
        }
    }

    // the desktop may have it, so the reason does not say "not sent"
    let (mut shell, mut desktop) = online();
    send(&mut shell, "one");
    assert_eq!(sends(&shell, &mut desktop).len(), 1);
    shell.closed(1006);
    reconnect(&mut shell, &mut desktop);
    desktop.read(&shell);
    shell.deliver(&mut desktop, &asking(false, true, true));
    assert!(sends(&shell, &mut desktop).is_empty());
    assert_eq!(failed(&shell), [failed_row("one", NOT_CONFIRMED)]);

    // no limit for the texts of messages that waited
    let (mut shell, mut desktop) = online();
    shell.closed(1006);
    let all: Vec<String> = (0..51).map(|n| format!("text {n}")).collect();
    for text in &all {
        send(&mut shell, text);
    }
    open(&mut shell, &mut desktop, "u");
    reconnect(&mut shell, &mut desktop);
    desktop.read(&shell);
    let mut list = threads(ThreadStatus::Idle);
    list[0].needs_you = true;
    shell.deliver(&mut desktop, &snap(list));
    assert!(sends(&shell, &mut desktop).is_empty());
    open(&mut shell, &mut desktop, "t");
    let kept: Vec<String> = failed(&shell).into_iter().map(|f| f.0).collect();
    assert_eq!(kept, all);
}

/// The commands among the frames read, as (id, thread, action).
fn commands_read(shell: &Shell, desktop: &mut FakeDesktop) -> Vec<(String, String, ThreadAction)> {
    desktop
        .read(shell)
        .into_iter()
        .filter_map(|m| match m {
            Message::Command { id, thread, action } => Some((id, thread, action)),
            _ => None,
        })
        .collect()
}

fn answer_yes() -> ThreadAction {
    ThreadAction::Answer {
        card: "card".into(),
        option: None,
        text: Some("yes".into()),
    }
}

/// A phone on a version `max` session whose open thread T shows a card.
fn carded(max: u16) -> (Shell, FakeDesktop) {
    let (mut shell, mut desktop) = online_version(max);
    shell.deliver(&mut desktop, &asking(false, true, true));
    (shell, desktop)
}

fn card_of(shell: &Shell) -> Option<String> {
    shell.view().thread.unwrap().card.map(|c| c.id)
}

fn without_card(seq: u32, base: u32) -> Message {
    let mut closed = change(seq, base);
    closed.cards = Some(Vec::new());
    Message::StateChange(closed)
}

#[test]
fn a_card_answer_waits_for_the_reconnect_and_never_acts_twice() {
    // the card is still open after the reconnect
    let (mut shell, mut desktop) = carded(SUPPORTED_VERSIONS.max);
    shell.closed(1006);
    assert!(composer(&shell).can_send);
    send(&mut shell, "yes");
    assert_eq!(card_of(&shell), None);
    send(&mut shell, "then this");
    assert_eq!(
        waiting(&shell),
        [
            row("yes", "Sends when connected", false),
            row("then this", "Sends when connected", true)
        ]
    );
    reconnect(&mut shell, &mut desktop);
    desktop.read(&shell);
    assert!(commands_read(&shell, &mut desktop).is_empty());
    shell.deliver(&mut desktop, &asking(false, true, true));
    let sent = commands_read(&shell, &mut desktop);
    assert_eq!(sent.len(), 1, "{sent:?}");
    assert_eq!((sent[0].1.as_str(), &sent[0].2), ("t", &answer_yes()));
    shell.deliver(&mut desktop, &without_card(1, 0));
    assert!(commands_read(&shell, &mut desktop).is_empty());
    answer(&mut shell, &mut desktop, &sent[0].0, true, None);
    let then = sends(&shell, &mut desktop);
    assert_eq!(then.len(), 1, "{then:?}");
    assert_eq!(then[0].2, "then this");
    assert!(failed(&shell).is_empty());

    // the card was closed before the reconnect
    let (mut shell, mut desktop) = carded(SUPPORTED_VERSIONS.max);
    shell.closed(1006);
    send(&mut shell, "yes");
    reconnect(&mut shell, &mut desktop);
    desktop.read(&shell);
    shell.deliver(&mut desktop, &snap(threads(ThreadStatus::Idle)));
    let sent = commands_read(&shell, &mut desktop);
    assert_eq!(sent.len(), 1, "{sent:?}");
    answer(
        &mut shell,
        &mut desktop,
        &sent[0].0,
        false,
        Some("This card is already closed."),
    );
    assert_eq!(
        failed(&shell),
        [failed_row("yes", "This card is already closed.")]
    );
    assert!(waiting(&shell).is_empty());

    // the connection is lost after the answer went out
    for max in [SUPPORTED_VERSIONS.max, ANSWER_ID_SINCE_VERSION - 1] {
        let (mut shell, mut desktop) = carded(max);
        send(&mut shell, "yes");
        let sent = commands_read(&shell, &mut desktop);
        assert_eq!(sent.len(), 1, "{sent:?}");
        shell.closed(1006);
        reconnect(&mut shell, &mut desktop);
        desktop.read(&shell);
        shell.deliver(&mut desktop, &asking(false, true, true));
        let again = commands_read(&shell, &mut desktop);
        if max >= ANSWER_ID_SINCE_VERSION {
            assert_eq!(again, sent);
            assert_eq!(card_of(&shell), None);
        } else {
            assert!(again.is_empty(), "{again:?}");
            assert_eq!(card_of(&shell), Some("card".into()));
            let c = composer(&shell);
            assert_eq!(c.draft, "yes");
            assert_eq!(c.error.as_deref(), Some(NOT_CONFIRMED));
        }
    }
}

/// The texts of the saved value.
fn saved(shell: &Shell) -> Option<Vec<String>> {
    let value: serde_json::Value =
        serde_json::from_slice(shell.waiting_store.as_ref()?).expect("JSON");
    let list = value["messages"].as_array().expect("a list");
    Some(
        list.iter()
            .map(|w| w["text"].as_str().expect("a text").to_owned())
            .collect(),
    )
}

fn texts(list: &[&str]) -> Vec<String> {
    list.iter().map(|t| (*t).to_owned()).collect()
}

/// An online phone without a connection that has `texts` waiting in T.
fn offline_with(messages: &[&str]) -> (Shell, FakeDesktop) {
    let (mut shell, desktop) = online();
    shell.closed(1006);
    for text in messages {
        send(&mut shell, text);
    }
    (shell, desktop)
}

/// A new app process on the same stores, started but not yet connected.
fn relaunch(old: &Shell) -> Shell {
    let mut shell = Shell::with_store(old.store.clone());
    shell.waiting_store.clone_from(&old.waiting_store);
    shell.send(Event::Start);
    shell
}

fn connect(shell: &mut Shell, desktop: &mut FakeDesktop) {
    assert_eq!(shell.connect_and_handshake(desktop), Ok(false));
    desktop.read(shell);
    shell.deliver(desktop, &snap(threads(ThreadStatus::Idle)));
}

#[test]
fn waiting_messages_survive_a_restart_and_end_with_the_pairing() {
    let (first, desktop) = offline_with(&["one", "two"]);
    assert_eq!(saved(&first), Some(texts(&["one", "two"])));
    let ids: Vec<String> =
        serde_json::from_slice::<serde_json::Value>(first.waiting_store.as_ref().unwrap()).unwrap()
            ["messages"]
            .as_array()
            .unwrap()
            .iter()
            .map(|w| w["id"].as_str().unwrap().to_owned())
            .collect();

    let mut desktop = desktop.restarted();
    let mut shell = relaunch(&first);
    connect(&mut shell, &mut desktop);
    let one = sends(&shell, &mut desktop);
    assert_eq!(one, [(ids[0].clone(), "t".into(), "one".into())]);
    answer(&mut shell, &mut desktop, &ids[0], true, None);
    assert_eq!(saved(&shell), Some(texts(&["two"])));
    let two = sends(&shell, &mut desktop);
    assert_eq!(two, [(ids[1].clone(), "t".into(), "two".into())]);
    answer(&mut shell, &mut desktop, &ids[1], true, None);
    assert_eq!(shell.waiting_store, None);
    assert!(shell.log.stores.iter().all(|s| *s == StoreOperation::Load));

    let mut desktop = desktop.restarted();
    let mut third = relaunch(&shell);
    connect(&mut third, &mut desktop);
    assert!(sends(&third, &mut desktop).is_empty());

    // cancel, unpair and revoke delete the value
    let (mut shell, _) = offline_with(&["one"]);
    let id = waiting_id(&shell);
    let writes = shell.log.stores.len();
    shell.send(Event::CancelWaiting { id });
    assert_eq!(shell.waiting_store, None);
    assert_eq!(shell.log.stores.len(), writes);

    let (mut shell, _) = offline_with(&["one"]);
    shell.send(Event::Unpair);
    assert_eq!(shell.waiting_store, None);

    let (mut shell, desktop) = offline_with(&["one"]);
    let mut desktop = desktop.restarted();
    desktop.registry.revoke(&desktop.device.unwrap());
    shell.advance(500);
    assert!(shell.connect_and_handshake(&mut desktop).is_err());
    assert_eq!(shell.state(), ConnectionView::Revoked);
    assert_eq!(shell.waiting_store, None);

    // in use elsewhere, an incompatible desktop and missing credentials keep it
    let (mut shell, _) = offline_with(&["one"]);
    let writes = shell.log.stores.len();
    shell.advance(500);
    shell.closed(4409);
    assert_eq!(saved(&shell), Some(texts(&["one"])));
    assert_eq!(shell.log.stores.len(), writes);

    let (mut shell, desktop) = offline_with(&["one"]);
    let writes = shell.log.stores.len();
    let mut desktop = desktop.restarted();
    desktop.versions = VersionRange { min: 0, max: 0 };
    shell.advance(500);
    assert!(shell.connect_and_handshake(&mut desktop).is_err());
    assert!(matches!(shell.state(), ConnectionView::Incompatible { .. }));
    assert_eq!(saved(&shell), Some(texts(&["one"])));
    assert_eq!(shell.log.stores.len(), writes);

    let mut blank = Shell::new();
    blank.waiting_store.clone_from(&first.waiting_store);
    blank.send(Event::Start);
    assert_eq!(blank.state(), ConnectionView::Unpaired);
    assert_eq!(saved(&blank), Some(texts(&["one", "two"])));
    let mut desktop = FakeDesktop::new();
    let code = desktop.pairing_code(5, 61_000);
    blank.send(Event::Pair { code, name: None });
    assert_eq!(blank.connect_and_handshake(&mut desktop), Ok(true));
    desktop.read(&blank);
    assert_eq!(blank.waiting_store, None);
    blank.deliver(&mut desktop, &snap(threads(ThreadStatus::Idle)));
    assert!(sends(&blank, &mut desktop).is_empty());

    // a value that could not be deleted never reaches the desktop of another pairing
    let (mut shell, _) = offline_with(&["one"]);
    shell.fail_waiting_writes = true;
    shell.send(Event::Unpair);
    let mut other = FakeDesktop::new();
    let code = other.pairing_code(7, 61_000);
    shell.send(Event::Pair { code, name: None });
    assert_eq!(shell.connect_and_handshake(&mut other), Ok(true));
    other.read(&shell);
    shell.deliver(&mut other, &snap(threads(ThreadStatus::Idle)));
    assert_eq!(saved(&shell), Some(texts(&["one"])), "every write failed");

    let mut other = other.restarted();
    let mut second = relaunch(&shell);
    assert_eq!(second.view().banner.detail, None);
    assert_eq!(second.waiting_store, None);
    connect(&mut second, &mut other);
    second.advance(5000);
    assert!(sends(&second, &mut other).is_empty());
}

fn writes(shell: &Shell) -> usize {
    shell
        .waiting_log
        .iter()
        .filter(|o| !matches!(o, WaitingStoreOperation::Load))
        .count()
}

fn reads(shell: &Shell) -> usize {
    shell.waiting_log.len() - writes(shell)
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn a_failed_or_slow_store_of_waiting_messages_loses_nothing() {
    // a failed write is repeated on foreground, or with the next change
    let (mut shell, _) = online();
    shell.closed(1006);
    shell.fail_waiting_writes = true;
    send(&mut shell, "one");
    assert_eq!(waiting(&shell), [waits("one")]);
    shell.fail_waiting_writes = false;
    shell.send(Event::Foreground);
    assert_eq!(saved(&shell), Some(texts(&["one"])));

    let (mut shell, _) = online();
    shell.closed(1006);
    shell.fail_waiting_writes = true;
    send(&mut shell, "one");
    shell.fail_waiting_writes = false;
    send(&mut shell, "two");
    assert_eq!(saved(&shell), Some(texts(&["one", "two"])));

    let (mut shell, mut desktop) = online();
    shell.closed(1006);
    shell.fail_waiting_writes = true;
    send(&mut shell, "one");
    reconnect(&mut shell, &mut desktop);
    desktop.read(&shell);
    shell.deliver(&mut desktop, &snap(threads(ThreadStatus::Idle)));
    let sent = sends(&shell, &mut desktop);
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0].2, "one");

    // also with a change that is not saved
    let (mut shell, mut desktop) = online();
    send(&mut shell, "one");
    desktop.read(&shell);
    shell.send(Event::Attach {
        thread: "t".into(),
        kind: AttachKind::File,
        name: "f.txt".into(),
        bytes: vec![1; 10],
    });
    shell.fail_waiting_writes = true;
    shell.closed(1006);
    assert_eq!(saved(&shell), None);
    shell.fail_waiting_writes = false;
    send(&mut shell, "two");
    assert_eq!(saved(&shell), Some(texts(&["one"])));

    // a failed read: nothing is written over the value, and it is read again
    let (first, desktop) = offline_with(&["one"]);
    let mut desktop = desktop.restarted();
    let mut shell = Shell::with_store(first.store.clone());
    shell.waiting_store.clone_from(&first.waiting_store);
    shell.fail_waiting_reads = true;
    shell.send(Event::Start);
    connect(&mut shell, &mut desktop);
    open(&mut shell, &mut desktop, "t");
    shell.closed(1006);
    send(&mut shell, "two");
    assert_eq!(writes(&shell), 0);
    shell.fail_waiting_reads = false;
    shell.send(Event::Foreground);
    assert_eq!(waiting(&shell), [waits("one"), waits("two")]);
    assert_eq!(saved(&shell), Some(texts(&["one", "two"])));
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    desktop.read(&shell);
    shell.deliver(&mut desktop, &snap(threads(ThreadStatus::Idle)));
    let one = sends(&shell, &mut desktop);
    assert_eq!((one.len(), one[0].2.as_str()), (1, "one"));
    answer(&mut shell, &mut desktop, &one[0].0, true, None);
    let two = sends(&shell, &mut desktop);
    assert_eq!((two.len(), two[0].2.as_str()), (1, "two"));

    // no value: writes go out at once and nothing is read again
    let (first, desktop) = online();
    let mut desktop = desktop.restarted();
    let mut shell = relaunch(&first);
    connect(&mut shell, &mut desktop);
    open(&mut shell, &mut desktop, "t");
    shell.closed(1006);
    send(&mut shell, "two");
    assert_eq!(saved(&shell), Some(texts(&["two"])));
    shell.send(Event::Foreground);
    assert_eq!(reads(&shell), 1);

    // a slow write neither delays nor replaces the write of the credentials
    let (mut shell, _) = online();
    shell.closed(1006);
    shell.defer_waiting = true;
    send(&mut shell, "one");
    assert_eq!(shell.waiting_held.len(), 1);
    let before = writes(&shell);
    shell.send(Event::Unpair);
    assert_eq!(shell.log.stores.last(), Some(&StoreOperation::Delete));
    assert_eq!(writes(&shell), before);
    shell.finish_waiting();
    shell.finish_waiting();
    assert_eq!(
        shell.waiting_log.last(),
        Some(&WaitingStoreOperation::Delete)
    );
    assert_eq!(shell.waiting_store, None);

    // and the other way round
    let mut desktop = FakeDesktop::new();
    let mut shell = Shell::new();
    shell.defer_writes = true;
    shell.send(Event::Start);
    let code = desktop.pairing_code(5, 61_000);
    shell.send(Event::Pair { code, name: None });
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(true));
    desktop.read(&shell);
    assert_eq!(shell.writes.len(), 1);
    shell.deliver(&mut desktop, &snap(threads(ThreadStatus::Idle)));
    open(&mut shell, &mut desktop, "t");
    shell.closed(1006);
    send(&mut shell, "one");
    assert_eq!(saved(&shell), Some(texts(&["one"])));
}

#[test]
fn failed_messages_survive_a_restart_and_end_with_the_pairing() {
    const REFUSED: &str = "No API key";
    let (mut shell, mut desktop) = online();
    send(&mut shell, "one");
    let one = sends(&shell, &mut desktop)[0].0.clone();
    answer(&mut shell, &mut desktop, &one, false, Some(REFUSED));

    shell.send(Event::Attach {
        thread: "t".into(),
        kind: AttachKind::File,
        name: "b.txt".into(),
        bytes: b"file".to_vec(),
    });
    send(&mut shell, "look");
    shell.advance(50);
    let upload = desktop
        .read(&shell)
        .into_iter()
        .find_map(|m| match m {
            Message::UploadStart { upload, .. } => Some(upload),
            _ => None,
        })
        .expect("the upload starts");
    shell.advance(50);
    desktop.read(&shell);
    let done = Message::UploadResult {
        upload,
        ok: true,
        error: None,
    };
    shell.deliver(&mut desktop, &done);
    let look = sends(&shell, &mut desktop)[0].0.clone();
    answer(&mut shell, &mut desktop, &look, false, Some(REFUSED));

    let long = "x".repeat(70_000);
    send(&mut shell, &long);
    assert!(sends(&shell, &mut desktop).is_empty());

    let mut desktop = desktop.restarted();
    let mut shell = relaunch(&shell);
    connect(&mut shell, &mut desktop);
    shell.advance(10_000);
    assert!(sends(&shell, &mut desktop).is_empty());
    open(&mut shell, &mut desktop, "t");
    let rows = shell.view().thread.expect("T is open").failed;
    let shown: Vec<(&str, &str, bool, bool)> = rows
        .iter()
        .map(|m| (m.text.as_str(), m.reason.as_str(), m.can_retry, m.can_edit))
        .collect();
    assert_eq!(
        shown,
        [
            ("one", REFUSED, true, true),
            ("look", "No API key The attachments are gone.", false, true),
            (long.as_str(), "Too long to send.", true, true),
        ]
    );

    shell.send(Event::Unpair);
    assert_eq!(shell.waiting_store, None);
    let mut other = FakeDesktop::new();
    let code = other.pairing_code(7, 61_000);
    shell.send(Event::Pair { code, name: None });
    assert_eq!(shell.connect_and_handshake(&mut other), Ok(true));
    other.read(&shell);
    shell.deliver(&mut other, &snap(threads(ThreadStatus::Idle)));
    open(&mut shell, &mut other, "t");
    assert!(failed(&shell).is_empty());
}

#[test]
fn a_late_tap_on_a_failed_message_leaves_the_open_thread_alone() {
    const REFUSED: &str = "No API key";
    for tap in ["Retry", "Edit"] {
        let (mut shell, mut desktop) = online();
        send(&mut shell, "one");
        let one = sends(&shell, &mut desktop)[0].0.clone();
        answer(&mut shell, &mut desktop, &one, false, Some(REFUSED));
        let id = shell.view().thread.expect("T is open").failed[0].id.clone();

        open(&mut shell, &mut desktop, "u");
        shell.send(match tap {
            "Retry" => Event::RetryFailed { id },
            _ => Event::EditFailed { id },
        });
        shell.advance(50);
        assert!(sends(&shell, &mut desktop).is_empty(), "{tap}");
        assert_eq!(composer(&shell).draft, "", "{tap}");

        open(&mut shell, &mut desktop, "t");
        assert_eq!(failed(&shell), [failed_row("one", REFUSED)], "{tap}");
    }
}
