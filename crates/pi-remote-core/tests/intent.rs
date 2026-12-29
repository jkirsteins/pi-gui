//! Tests for the open thread's intent: mirror, view and diagrams.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

const PNG: [u8; 8] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const NOT_CONFIRMED: &str = "Not confirmed yet.";
const EMPTY_LINE: &str = "No intent yet. It shows the first message once there is one.";

fn span(text: &str) -> SpanView {
    SpanView {
        text: text.into(),
        bold: false,
        italic: false,
        strike: false,
        code: false,
        link: None,
    }
}

fn bold(text: &str) -> SpanView {
    SpanView {
        bold: true,
        ..span(text)
    }
}

fn intent(kind: IntentKind, text: &str) -> ThreadIntent {
    ThreadIntent {
        kind,
        text: text.into(),
    }
}

fn with_intent(seq: u32, thread: &str, intent: Option<ThreadIntent>) -> Message {
    Message::StateSnapshot(StateSnapshot {
        seq,
        projects: vec![project("p", "P")],
        threads: vec![thread_summary("T"), thread_summary("U")],
        transcript: Some(page(thread, 0, Vec::new())),
        cards: Vec::new(),
        mcp_waits: Vec::new(),
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits: Vec::new(),
        intent,
        workflow: None,
    })
}

fn thread_summary(id: &str) -> ThreadSummary {
    thread(id, "p", id, ThreadStatus::Idle)
}

fn intent_change(seq: u32, base: u32, intent: Option<ThreadIntent>) -> Message {
    Message::StateChange(StateChange {
        intent,
        ..change(seq, base)
    })
}

fn assert_empty(view: &IntentView) {
    assert_eq!(view.kind, IntentKindView::Empty);
    assert_eq!(view.note.as_deref(), Some(EMPTY_LINE));
    assert!(view.blocks.is_empty());
}

fn open_intent(shell: &Shell) -> IntentView {
    shell.view().thread.expect("a thread is open").intent
}

fn opened(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.deliver(
        desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread_summary("T"), thread_summary("U")],
            None,
        ),
    );
    shell.send(Event::OpenThread { thread: "T".into() });
    shell
}

#[test]
fn the_open_thread_shows_its_intent_and_follows_changes() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);
    assert_empty(&open_intent(&shell));

    shell.deliver(
        &mut desktop,
        &with_intent(
            2,
            "T",
            Some(intent(IntentKind::Unconfirmed, "Show the **goal**.")),
        ),
    );
    let view = open_intent(&shell);
    assert_eq!(view.kind, IntentKindView::Unconfirmed);
    assert_eq!(view.note.as_deref(), Some(NOT_CONFIRMED));
    assert_eq!(
        view.blocks,
        vec![BlockView::Paragraph {
            spans: vec![span("Show the "), bold("goal"), span(".")],
        }]
    );

    let text = "## Goal\n\nShow it.\n\n```mermaid\nflowchart TD\n  A-->B\n```";
    shell.deliver(
        &mut desktop,
        &intent_change(3, 2, Some(intent(IntentKind::Understanding, text))),
    );
    let view = open_intent(&shell);
    assert_eq!(view.kind, IntentKindView::Understanding);
    assert_eq!(view.note, None);
    assert_eq!(
        view.blocks,
        vec![
            BlockView::Heading {
                level: 2,
                spans: vec![span("Goal")],
            },
            BlockView::Paragraph {
                spans: vec![span("Show it.")],
            },
            BlockView::Diagram {
                key: pi_remote_core::diagram::key("flowchart TD\n  A-->B"),
                source: "flowchart TD\n  A-->B".into(),
            },
        ]
    );

    shell.deliver(&mut desktop, &intent_change(4, 3, None));
    assert_eq!(open_intent(&shell), view);

    shell.deliver(
        &mut desktop,
        &intent_change(5, 4, Some(intent(IntentKind::Empty, ""))),
    );
    let view = open_intent(&shell);
    assert_eq!(view.kind, IntentKindView::Empty);
    assert_eq!(view.note.as_deref(), Some(EMPTY_LINE));
    assert!(view.blocks.is_empty());

    shell.send(Event::OpenThread { thread: "U".into() });
    assert_empty(&open_intent(&shell));
    shell.deliver(&mut desktop, &with_intent(6, "U", None));
    assert_empty(&open_intent(&shell));
}

#[test]
fn a_diagram_in_the_intent_draws_like_a_transcript_diagram() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);
    let source = "flowchart TD\n  A-->B";
    let text = format!("```mermaid\n{source}\n```");
    shell.deliver(
        &mut desktop,
        &with_intent(2, "T", Some(intent(IntentKind::Understanding, &text))),
    );
    let key = pi_remote_core::diagram::key(source);
    shell.send(Event::Appearance { dark: false });
    let before = shell.images.len();
    shell.send(Event::LoadImage { key: key.clone() });
    let state = shell
        .view()
        .thread
        .expect("a thread is open")
        .images
        .into_iter()
        .find(|image| image.key == key)
        .expect("the diagram is listed")
        .state;
    assert_eq!(state, ImageStateView::Ready);
    let drawn: Vec<_> = shell.images[before..].to_vec();
    assert_eq!(drawn.len(), 1);
    assert_eq!(drawn[0].key, key);
    assert_eq!(drawn[0].bytes[..8], PNG);
}

#[test]
fn an_intent_change_for_the_old_thread_does_not_reach_a_new_one() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);
    shell.deliver(
        &mut desktop,
        &with_intent(2, "T", Some(intent(IntentKind::Message, "Old thread"))),
    );
    shell.send(Event::OpenThread { thread: "U".into() });
    assert_empty(&open_intent(&shell));

    shell.deliver(
        &mut desktop,
        &intent_change(3, 2, Some(intent(IntentKind::Message, "Changed for T"))),
    );
    assert_empty(&open_intent(&shell));

    shell.deliver(
        &mut desktop,
        &with_intent(4, "U", Some(intent(IntentKind::Message, "New thread"))),
    );
    let view = open_intent(&shell);
    assert_eq!(view.kind, IntentKindView::Message);
    shell.deliver(
        &mut desktop,
        &intent_change(5, 4, Some(intent(IntentKind::Empty, ""))),
    );
    assert_eq!(open_intent(&shell).kind, IntentKindView::Empty);
}
