//! Tests for the open workflow thread's board: mirror, view and the approve button.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn row(
    task: &str,
    title: &str,
    kind: BoardNodeKind,
    label: &str,
    error: Option<&str>,
    lead: Option<&str>,
) -> BoardRow {
    BoardRow {
        task_id: task.into(),
        title: title.into(),
        kind,
        label: label.into(),
        error: error.map(str::to_owned),
        lead: lead.map(str::to_owned),
    }
}

fn approval(thread: &str, card: &str, title: &str, message: &str) -> BoardApproval {
    BoardApproval {
        thread: thread.into(),
        card: card.into(),
        title: title.into(),
        message: message.into(),
    }
}

fn board() -> WorkflowBoard {
    WorkflowBoard {
        parent_task: "TASK-1".into(),
        total: 6,
        merged: 1,
        needs_you: 1,
        running: 0,
        failed: 1,
        slots: 1,
        concurrency: 1,
        attention: vec![
            BoardAttention {
                task_id: "TASK-1.3".into(),
                title: "Third".into(),
                kind: BoardNodeKind::Failed,
                lead: None,
            },
            BoardAttention {
                task_id: "TASK-1.1".into(),
                title: "First".into(),
                kind: BoardNodeKind::NeedsYou,
                lead: Some("ws:lead".into()),
            },
        ],
        steps: vec![
            BoardStep {
                name: "Plans".into(),
                after: Vec::new(),
                rows: vec![
                    row(
                        "TASK-1.1",
                        "First",
                        BoardNodeKind::NeedsYou,
                        "Needs you",
                        None,
                        Some("ws:lead"),
                    ),
                    row(
                        "TASK-1.2",
                        "Second",
                        BoardNodeKind::Done,
                        "Done",
                        None,
                        None,
                    ),
                    row(
                        "TASK-1.3",
                        "Third",
                        BoardNodeKind::Failed,
                        "Failed",
                        Some("Gate failed."),
                        None,
                    ),
                ],
            },
            BoardStep {
                name: "Checkout".into(),
                after: vec!["TASK-1.1".into()],
                rows: vec![
                    row(
                        "TASK-1.4",
                        "Fourth",
                        BoardNodeKind::Waiting,
                        "Waiting",
                        None,
                        None,
                    ),
                    row(
                        "TASK-1.5",
                        "Fifth",
                        BoardNodeKind::Waiting,
                        "Blocked: TASK-1.3 ended without a merge",
                        None,
                        None,
                    ),
                    row(
                        "TASK-1.6",
                        "Sixth",
                        BoardNodeKind::Queued,
                        "Ready - queued",
                        None,
                        None,
                    ),
                ],
            },
        ],
        approvals: vec![approval("ws:lead", "r1", "First", "Two scenarios.")],
    }
}

fn summary(id: &str) -> ThreadSummary {
    thread(id, "p", id, ThreadStatus::Idle)
}

fn with_board(seq: u32, thread: &str, workflow: Option<WorkflowBoard>) -> Message {
    Message::StateSnapshot(StateSnapshot {
        seq,
        projects: vec![project("p", "P")],
        threads: vec![summary("W"), summary("U")],
        transcript: Some(page(thread, 0, Vec::new())),
        cards: Vec::new(),
        mcp_waits: Vec::new(),
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits: Vec::new(),
        intent: None,
        workflow,
    })
}

fn board_change(seq: u32, base: u32, workflow: WorkflowBoard) -> Message {
    Message::StateChange(StateChange {
        workflow: Some(workflow),
        ..change(seq, base)
    })
}

fn opened(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.deliver(
        desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![summary("W"), summary("U")],
            None,
        ),
    );
    shell.send(Event::OpenThread { thread: "W".into() });
    desktop.read(&shell);
    shell
}

fn open_board(shell: &Shell) -> Option<WorkflowBoardView> {
    shell.view().thread.expect("a thread is open").workflow
}

fn paragraph(text: &str) -> BlockView {
    BlockView::Paragraph {
        spans: vec![SpanView {
            text: text.into(),
            bold: false,
            italic: false,
            strike: false,
            code: false,
            link: None,
        }],
    }
}

#[test]
fn the_open_workflow_thread_shows_its_board_and_follows_changes() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);
    assert_eq!(open_board(&shell), None);

    shell.deliver(&mut desktop, &with_board(2, "W", Some(board())));
    let view = open_board(&shell).expect("a board");
    assert_eq!(view.title, "Workflow: TASK-1");
    assert_eq!(
        (view.done.as_str(), view.merged, view.total),
        ("1 of 6 done", 1, 6)
    );
    assert_eq!(view.counts, vec!["1 needs you", "1 failed"]);
    assert_eq!(view.slots, "1 of 1 slots in use");
    let attention: Vec<_> = view
        .attention
        .iter()
        .map(|a| (a.text.as_str(), a.title.as_str(), a.kind, a.lead.as_deref()))
        .collect();
    assert_eq!(
        attention,
        vec![
            ("TASK-1.3 failed", "Third", BoardKindView::Failed, None),
            (
                "TASK-1.1 needs you",
                "First",
                BoardKindView::NeedsYou,
                Some("ws:lead")
            ),
        ]
    );

    let one = &view.steps[0];
    assert_eq!(
        (one.number, one.name.as_str(), one.after.clone()),
        (1, "Plans", None)
    );
    assert_eq!(one.progress, "1 of 3 done");
    assert!(!one.complete);
    assert_eq!(one.fold.as_deref(), Some("1 done"));
    let rows: Vec<_> = one
        .rows
        .iter()
        .map(|r| {
            (
                r.task_id.as_str(),
                r.status.as_str(),
                r.error.as_deref(),
                r.folded,
            )
        })
        .collect();
    assert_eq!(
        rows,
        vec![
            ("TASK-1.1", "Needs you", None, false),
            ("TASK-1.2", "Done", None, true),
            ("TASK-1.3", "Failed", Some("Gate failed."), false),
        ]
    );
    let two = &view.steps[1];
    assert_eq!(two.name, "Checkout");
    assert_eq!(two.after.as_deref(), Some("after TASK-1.1"));
    assert_eq!(two.progress, "0 of 3 done");
    assert_eq!(two.fold, None);
    assert!(two.rows.iter().all(|r| !r.folded));

    let designs = view.designs.expect("designs");
    assert_eq!(designs.heading, "Designs ready for approval");
    assert_eq!(designs.approvals.len(), 1);
    assert_eq!(designs.approvals[0].title, "First");
    assert_eq!(
        designs.approvals[0].blocks,
        vec![paragraph("Two scenarios.")]
    );
    assert_eq!(designs.button.as_deref(), Some("Approve 1 design"));
    assert!(!designs.approving);
    assert_eq!(designs.error, None);

    let mut done = board();
    for (index, row) in done.steps[0].rows.iter_mut().enumerate() {
        row.kind = BoardNodeKind::Done;
        row.label = "Done".into();
        row.error = None;
        row.lead = None;
        assert!(index < 3);
    }
    done.approvals
        .push(approval("ws:other", "r2", "Second", "More."));
    shell.deliver(&mut desktop, &board_change(3, 2, done));
    let view = open_board(&shell).expect("a board");
    assert!(view.steps[0].complete);
    assert_eq!(view.steps[0].progress, "3 of 3 done");
    assert_eq!(view.steps[0].fold, None);
    assert_eq!(
        view.designs.expect("designs").button.as_deref(),
        Some("Approve 2 designs")
    );

    shell.send(Event::OpenThread { thread: "U".into() });
    assert_eq!(open_board(&shell), None);
    shell.deliver(&mut desktop, &board_change(4, 3, board()));
    assert_eq!(open_board(&shell), None);
    shell.deliver(&mut desktop, &with_board(5, "U", None));
    assert_eq!(open_board(&shell), None);
}

fn answer(thread: &str, card: &str) -> Message {
    Message::Command {
        id: String::new(),
        thread: thread.into(),
        action: ThreadAction::Answer {
            card: card.into(),
            option: Some(0),
            text: None,
        },
    }
}

fn result(id: &str, ok: bool, error: Option<&str>) -> Message {
    Message::CommandResult {
        id: id.into(),
        ok,
        error: error.map(str::to_owned),
        thread: None,
        run: None,
    }
}

fn without_ids(messages: Vec<Message>) -> Vec<Message> {
    messages
        .into_iter()
        .map(|message| match message {
            Message::Command { thread, action, .. } => Message::Command {
                id: String::new(),
                thread,
                action,
            },
            other => other,
        })
        .collect()
}

fn command_ids(messages: &[Message]) -> Vec<String> {
    messages
        .iter()
        .filter_map(|m| match m {
            Message::Command { id, .. } => Some(id.clone()),
            _ => None,
        })
        .collect()
}

#[test]
fn approve_designs_answers_each_listed_design_through_its_own_lead() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);
    let mut two = board();
    two.approvals = vec![
        approval("ws:l1", "r1", "First", "One."),
        approval("ws:l2", "r2", "Second", "Two."),
    ];
    shell.deliver(&mut desktop, &with_board(2, "W", Some(two.clone())));

    shell.send(Event::ApproveDesigns);
    let sent = desktop.read(&shell);
    let ids = command_ids(&sent);
    assert_eq!(ids.len(), 2);
    assert_eq!(
        without_ids(sent),
        vec![answer("ws:l1", "r1"), answer("ws:l2", "r2")]
    );
    let designs = open_board(&shell).unwrap().designs.unwrap();
    assert!(designs.approving);

    shell.send(Event::ApproveDesigns);
    assert!(desktop.read(&shell).is_empty());

    shell.deliver(&mut desktop, &result(&ids[0], true, None));
    shell.deliver(
        &mut desktop,
        &result(&ids[1], false, Some("This card is already closed.")),
    );
    let view = shell.view().thread.unwrap();
    let designs = view.workflow.unwrap().designs.unwrap();
    assert!(!designs.approving);
    assert_eq!(
        designs.error.as_deref(),
        Some("This card is already closed.")
    );
    assert_eq!(view.composer.error, None);

    shell.send(Event::OpenThread { thread: "U".into() });
    shell.send(Event::OpenThread { thread: "W".into() });
    desktop.read(&shell);
    shell.deliver(&mut desktop, &with_board(3, "W", Some(two)));
    let designs = open_board(&shell).unwrap().designs.unwrap();
    assert_eq!(designs.error, None);

    shell.presence(false);
    shell.send(Event::ApproveDesigns);
    assert!(desktop.read(&shell).is_empty());
}
