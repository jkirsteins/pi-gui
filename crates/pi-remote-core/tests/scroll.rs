//! Tests for the phone core's jump decisions: own sends jump, other events do not, and scroll events render only on change.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn entries(count: u32) -> Vec<TranscriptEntry> {
    (0..count)
        .map(|i| entry(i, EntryKind::Assistant, &format!("Line {i}"), false))
        .collect()
}

fn snap(seq: u32, status: ThreadStatus, count: u32, card: bool, queue: bool) -> Message {
    let Message::StateSnapshot(mut shot) = snapshot(
        seq,
        vec![project("P", "P")],
        vec![thread("T", "P", "Work", status)],
        Some(page("T", 0, entries(count))),
    ) else {
        unreachable!()
    };
    if card {
        shot.cards = vec![Card {
            id: "c1".into(),
            thread: "T".into(),
            subtask: None,
            from: None,
            heading: "Which?".into(),
            options: vec!["A".into()],
            close: CardClose::Dismiss,
        }];
    }
    if queue {
        shot.queue = vec![QueuedMessage {
            id: "q1".into(),
            text: "queued".into(),
            attachments: 0,
            can_steer: true,
            can_edit: true,
            steering: false,
        }];
    }
    Message::StateSnapshot(shot)
}

fn scroll(shell: &Shell) -> TranscriptScrollView {
    shell.view().thread.expect("a thread is open").scroll
}

fn geometry(shell: &mut Shell, top: u32, bottom: u32, content: u32) {
    shell.send(Event::TranscriptGeometry {
        top,
        bottom,
        content,
    });
}

/// The user drags up to 600 points from the bottom and lets go.
fn scroll_up(shell: &mut Shell) {
    shell.send(Event::TranscriptPhase {
        phase: ScrollPhaseView::Interacting,
    });
    geometry(shell, 600, 1400, 2000);
    shell.send(Event::TranscriptPhase {
        phase: ScrollPhaseView::Idle,
    });
}

fn opened(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.send(Event::OpenThread { thread: "T".into() });
    desktop.read(&shell);
    shell.deliver(desktop, &snap(1, ThreadStatus::Idle, 50, false, false));
    geometry(&mut shell, 1200, 2000, 2000);
    shell
}

fn jumps_once(shell: &mut Shell, desktop: &mut FakeDesktop, event: Event) {
    scroll_up(shell);
    let before = scroll(shell).to_bottom;
    assert_ne!(scroll(shell).button, JumpButtonView::Hidden);
    shell.send(event);
    assert!(!desktop.read(shell).is_empty(), "the send went out");
    let after = scroll(shell);
    assert_eq!(after.to_bottom, before + 1);
    assert_eq!(after.button, JumpButtonView::Hidden);
}

#[test]
fn the_core_jumps_on_its_own_sends_only_and_renders_scroll_events_only_on_change() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);

    jumps_once(&mut shell, &mut desktop, Event::Send { text: "one".into() });

    shell.deliver(
        &mut desktop,
        &snap(2, ThreadStatus::Running, 50, false, true),
    );
    jumps_once(
        &mut shell,
        &mut desktop,
        Event::Queue { text: "two".into() },
    );
    jumps_once(
        &mut shell,
        &mut desktop,
        Event::Steer {
            text: "three".into(),
        },
    );

    shell.deliver(&mut desktop, &snap(3, ThreadStatus::Idle, 50, true, false));
    jumps_once(
        &mut shell,
        &mut desktop,
        Event::Send {
            text: "typed answer".into(),
        },
    );

    shell.deliver(&mut desktop, &snap(4, ThreadStatus::Idle, 50, false, false));
    scroll_up(&mut shell);
    let before = scroll(&shell).to_bottom;
    shell.send(Event::Send { text: "  ".into() });
    assert_eq!(scroll(&shell).to_bottom, before, "a blank send");

    let mut update = change(5, 4);
    update.transcript = Some(page(
        "T",
        50,
        vec![entry(50, EntryKind::User, "from desktop", false)],
    ));
    shell.deliver(&mut desktop, &Message::StateChange(update));
    assert_eq!(scroll(&shell).to_bottom, before, "a desktop entry");

    let mut other = FakeDesktop::new();
    let mut editing = opened(&mut other);
    editing.deliver(&mut other, &snap(2, ThreadStatus::Running, 50, false, true));
    scroll_up(&mut editing);
    let before_edit = scroll(&editing).to_bottom;
    editing.send(Event::EditQueued {
        message: "q1".into(),
        draft: String::new(),
    });
    editing.send(Event::Queue {
        text: "edited".into(),
    });
    assert!(!other.read(&editing).is_empty(), "the edit went out");
    assert_eq!(
        scroll(&editing).to_bottom,
        before_edit,
        "a finished queued edit"
    );

    shell.send(Event::JumpToLatest);
    assert_eq!(scroll(&shell).to_bottom, before + 1);
    assert_eq!(scroll(&shell).button, JumpButtonView::Hidden);

    geometry(&mut shell, 1200, 2000, 2000);
    let renders = shell.log.renders;
    geometry(&mut shell, 1200, 2000, 2000);
    shell.send(Event::TranscriptPhase {
        phase: ScrollPhaseView::Idle,
    });
    assert_eq!(
        shell.log.renders, renders,
        "unchanged scroll events render nothing"
    );
}

#[test]
fn a_settle_after_a_user_scroll_renders_nothing_and_does_not_jump() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);
    geometry(&mut shell, 1200, 2000, 2300);
    let pinned = scroll(&shell).to_bottom;
    shell.send(Event::TranscriptPhase {
        phase: ScrollPhaseView::Interacting,
    });
    geometry(&mut shell, 800, 1600, 2300);
    shell.send(Event::TranscriptPhase {
        phase: ScrollPhaseView::Idle,
    });
    let renders = shell.log.renders;
    let request = scroll(&shell).to_bottom;
    shell.send(Event::TranscriptSettle { request });
    assert_eq!(scroll(&shell).to_bottom, pinned, "the settle does not jump");
    assert_eq!(shell.log.renders, renders, "the settle renders nothing");
}

#[test]
fn a_settle_for_an_older_request_is_ignored() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);
    geometry(&mut shell, 1200, 2000, 2300);
    let first = scroll(&shell).to_bottom;
    geometry(&mut shell, 1500, 2300, 2300);
    geometry(&mut shell, 1500, 2300, 2600);
    let second = scroll(&shell).to_bottom;
    assert!(second > first, "two pins");
    geometry(&mut shell, 1470, 2270, 2600);
    let renders = shell.log.renders;
    shell.send(Event::TranscriptSettle { request: first });
    assert_eq!(
        scroll(&shell).to_bottom,
        second,
        "an older settle does not jump"
    );
    assert_eq!(
        shell.log.renders, renders,
        "an older settle renders nothing"
    );
}

#[test]
fn a_settle_after_close_thread_does_not_jump() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);
    shell.send(Event::JumpToLatest);
    let r = scroll(&shell).to_bottom;
    shell.send(Event::CloseThread);
    shell.send(Event::OpenThread { thread: "T".into() });
    desktop.read(&shell);
    geometry(&mut shell, 1200, 2000, 2100);
    shell.send(Event::TranscriptSettle { request: r });
    assert_eq!(scroll(&shell).to_bottom, r);
}
