//! Tests for the open thread's queue and the phone's edit of a queued message.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn item(id: &str, text: &str, attachments: u32, can_steer: bool, can_edit: bool) -> QueuedMessage {
    QueuedMessage {
        id: id.into(),
        text: text.into(),
        attachments,
        can_steer,
        can_edit,
        steering: false,
    }
}

fn open_snapshot(
    seq: u32,
    threads: Vec<ThreadSummary>,
    open: &str,
    queue: Vec<QueuedMessage>,
) -> Message {
    let Message::StateSnapshot(mut shot) = snapshot(
        seq,
        vec![project("P", "P")],
        threads,
        Some(page(open, 0, vec![])),
    ) else {
        unreachable!()
    };
    shot.queue = queue;
    Message::StateSnapshot(shot)
}

fn queue_change(seq: u32, base: u32, queue: Vec<QueuedMessage>) -> Message {
    let mut c = change(seq, base);
    c.queue = Some(queue);
    Message::StateChange(c)
}

fn threads() -> Vec<ThreadSummary> {
    vec![
        thread("T", "P", "Work", ThreadStatus::Running),
        thread("U", "P", "Other", ThreadStatus::Running),
    ]
}

fn two_items() -> Vec<QueuedMessage> {
    vec![
        item("q1", "Run the tests", 2, true, true),
        item("q2", "Fix this line", 0, false, false),
    ]
}

fn opened(desktop: &mut FakeDesktop, queue: Vec<QueuedMessage>) -> Shell {
    let mut shell = paired_online(desktop);
    shell.send(Event::OpenThread { thread: "T".into() });
    desktop.read(&shell);
    shell.deliver(desktop, &open_snapshot(1, threads(), "T", queue));
    shell
}

fn queue_view(shell: &Shell) -> Vec<QueuedItemView> {
    shell.view().thread.expect("open thread").queue
}

fn flags(shell: &Shell) -> Vec<(String, bool, bool, bool)> {
    queue_view(shell)
        .into_iter()
        .map(|i| (i.id, i.can_steer, i.can_edit, i.can_delete))
        .collect()
}

fn composer(shell: &Shell) -> ComposerView {
    shell.view().thread.expect("open thread").composer
}

fn actions(messages: Vec<Message>) -> Vec<ThreadAction> {
    messages
        .into_iter()
        .map(|m| match m {
            Message::Command { action, .. } => action,
            other => panic!("not a command: {other:?}"),
        })
        .collect()
}

fn command_id(message: &Message) -> String {
    let Message::Command { id, .. } = message else {
        panic!("not a command: {message:?}")
    };
    id.clone()
}

fn result(id: &str, error: Option<&str>) -> Message {
    Message::CommandResult {
        id: id.into(),
        ok: error.is_none(),
        error: error.map(str::to_owned),
        thread: None,
        run: None,
    }
}

fn steer(message: &str) -> Event {
    Event::SteerQueued {
        message: message.into(),
    }
}

fn remove(message: &str) -> Event {
    Event::RemoveQueued {
        message: message.into(),
    }
}

#[test]
fn the_open_threads_queue_follows_the_desktop_and_its_actions_are_gated() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop, two_items());
    assert_eq!(desktop.session.as_ref().map(Session::version), Some(20));

    let view = queue_view(&shell);
    assert_eq!(
        view.iter()
            .map(|i| (i.id.as_str(), i.text.as_str(), i.attachments))
            .collect::<Vec<_>>(),
        [("q1", "Run the tests", 2), ("q2", "Fix this line", 0)]
    );
    assert_eq!(
        flags(&shell),
        [
            ("q1".into(), true, true, true),
            ("q2".into(), false, false, true)
        ]
    );

    shell.send(steer("q2"));
    assert!(desktop.read(&shell).is_empty());
    shell.send(steer("q1"));
    let sent = desktop.read(&shell);
    assert_eq!(
        actions(sent.clone()),
        [ThreadAction::SteerQueued {
            message: "q1".into()
        }]
    );
    assert_eq!(
        flags(&shell),
        [
            ("q1".into(), false, false, false),
            ("q2".into(), false, false, true)
        ]
    );
    assert!(queue_view(&shell)[0].steering);
    shell.deliver(
        &mut desktop,
        &result(&command_id(&sent[0]), Some("The queued message is gone.")),
    );
    let first = &queue_view(&shell)[0];
    assert!(!first.steering);
    assert_eq!(first.error.as_deref(), Some("The queued message is gone."));
    assert_eq!(composer(&shell).error, None);
    shell.send(remove("q2"));
    let sent = desktop.read(&shell);
    assert_eq!(
        actions(sent.clone()),
        [ThreadAction::RemoveQueued {
            message: "q2".into()
        }]
    );
    assert_eq!(queue_view(&shell).len(), 1);
    shell.deliver(
        &mut desktop,
        &result(&command_id(&sent[0]), Some("Not removed.")),
    );
    assert_eq!(queue_view(&shell)[1].error.as_deref(), Some("Not removed."));

    shell.deliver(
        &mut desktop,
        &queue_change(2, 1, vec![item("q2", "Fix this line", 0, false, false)]),
    );
    assert_eq!(
        queue_view(&shell)
            .iter()
            .map(|i| i.id.as_str())
            .collect::<Vec<_>>(),
        ["q2"]
    );
    shell.deliver(&mut desktop, &queue_change(3, 2, vec![]));
    assert!(queue_view(&shell).is_empty());
    shell.deliver(&mut desktop, &queue_change(4, 3, two_items()));
    assert_eq!(queue_view(&shell).len(), 2);

    shell.send(Event::OpenThread { thread: "U".into() });
    assert!(queue_view(&shell).is_empty());
    actions_are_off_when_the_view_is_not_writable();
}

fn actions_are_off_when_the_view_is_not_writable() {
    let all_off = |shell: &mut Shell, desktop: &mut FakeDesktop| {
        assert_eq!(
            flags(shell),
            [
                ("q1".into(), false, false, false),
                ("q2".into(), false, false, false)
            ]
        );
        shell.send(steer("q1"));
        shell.send(remove("q2"));
        assert!(desktop.read(shell).is_empty());
    };

    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 11 };
    let mut v11 = opened(&mut old, two_items());
    assert_eq!(old.session.as_ref().map(Session::version), Some(11));
    all_off(&mut v11, &mut old);

    let mut desktop = FakeDesktop::new();
    let mut stale = opened(&mut desktop, two_items());
    stale.closed(1006);
    stale.advance(500);
    assert_eq!(stale.connect_and_handshake(&mut desktop), Ok(false));
    assert!(stale.view().stale);
    desktop.read(&stale);
    all_off(&mut stale, &mut desktop);

    let mut desktop = FakeDesktop::new();
    let mut worker = paired_online(&mut desktop);
    worker.send(Event::OpenThread { thread: "W".into() });
    desktop.read(&worker);
    let mut member = thread("W", "P", "Worker", ThreadStatus::Running);
    member.task_lead = Some("T".into());
    worker.deliver(
        &mut desktop,
        &open_snapshot(1, vec![member], "W", two_items()),
    );
    assert_eq!(queue_view(&worker).len(), 2);
    let worker_flags = flags(&worker);
    assert!(worker_flags.iter().all(|f| !f.1 && !f.2 && !f.3));
    worker.send(steer("q1"));
    worker.send(remove("q2"));
    assert!(desktop.read(&worker).is_empty());
}

#[test]
fn editing_a_queued_message_fills_the_composer_requeues_cancels_and_ends() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop, two_items());
    let edit = |message: &str| Event::EditQueued {
        message: message.into(),
        draft: "half".into(),
    };

    shell.send(edit("q2"));
    assert!(desktop.read(&shell).is_empty());
    assert!(!composer(&shell).editing);
    assert!(composer(&shell).fill.is_none());

    shell.send(edit("q1"));
    let c = composer(&shell);
    assert!(c.editing);
    let fill = c.fill.clone().expect("a fill");
    assert_eq!(fill.text, "Run the tests");
    assert!(queue_view(&shell).iter().any(|i| i.id == "q1" && i.editing));
    assert!(queue_view(&shell).iter().all(|i| !i.can_edit));
    assert!(!c.can_send && !c.can_steer && c.can_queue);
    assert!(desktop.read(&shell).is_empty());

    shell.send(Event::Queue {
        text: "Run all tests".into(),
    });
    let sent = desktop.read(&shell);
    assert_eq!(
        actions(sent.clone()),
        [ThreadAction::EditQueued {
            message: "q1".into(),
            text: "Run all tests".into()
        }]
    );
    assert!(!composer(&shell).editing);
    assert_eq!(composer(&shell).fill.expect("a fill").text, "half");
    assert_eq!(queue_view(&shell)[0].text, "Run all tests");
    // The desktop sends the queue before the result.
    let mut edited = two_items();
    edited[0].text = "Run all tests".into();
    shell.deliver(&mut desktop, &queue_change(2, 1, edited));
    shell.deliver(&mut desktop, &result(&command_id(&sent[0]), None));

    shell.send(edit("q1"));
    let started = composer(&shell).fill.expect("a fill");
    shell.send(Event::CancelQueuedEdit);
    let c = composer(&shell);
    assert!(!c.editing);
    let restored = c.fill.expect("a fill");
    assert_eq!(restored.text, "half");
    assert!(restored.id > started.id);
    assert!(desktop.read(&shell).is_empty());

    shell.send(edit("q1"));
    assert!(composer(&shell).editing);
    let before = composer(&shell).fill;
    shell.deliver(
        &mut desktop,
        &queue_change(3, 2, vec![item("q2", "Fix this line", 0, false, false)]),
    );
    assert!(!composer(&shell).editing);
    assert_eq!(composer(&shell).fill, before);

    shell.deliver(
        &mut desktop,
        &queue_change(4, 3, vec![item("q3", "Third", 0, true, true)]),
    );
    shell.send(edit("q3"));
    assert!(composer(&shell).editing);
    let before = composer(&shell).fill;
    shell.send(Event::OpenThread { thread: "U".into() });
    assert!(!composer(&shell).editing);
    assert_eq!(composer(&shell).fill, before);
}
