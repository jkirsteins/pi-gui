//! Tests for the workflow board's wire form.

use pi_remote_protocol::{
    BoardApproval, BoardAttention, BoardNodeKind, BoardRow, BoardStep, Message, StateChange,
    StateSnapshot, WorkflowBoard,
};

fn snapshot(workflow: Option<WorkflowBoard>) -> StateSnapshot {
    StateSnapshot {
        seq: 1,
        projects: Vec::new(),
        threads: Vec::new(),
        transcript: None,
        cards: Vec::new(),
        mcp_waits: Vec::new(),
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits: Vec::new(),
        intent: None,
        workflow,
    }
}

fn board(attention: bool, after: Vec<String>, approvals: bool) -> WorkflowBoard {
    WorkflowBoard {
        parent_task: "TASK-1".into(),
        total: 2,
        merged: 0,
        needs_you: 1,
        running: 0,
        failed: 0,
        slots: 1,
        concurrency: 1,
        attention: if attention {
            vec![BoardAttention {
                task_id: "TASK-1.1".into(),
                title: "First".into(),
                kind: BoardNodeKind::NeedsYou,
                lead: Some("ws:lead".into()),
            }]
        } else {
            Vec::new()
        },
        steps: vec![BoardStep {
            name: "Step 1".into(),
            after,
            rows: vec![
                BoardRow {
                    task_id: "TASK-1.1".into(),
                    title: "First".into(),
                    kind: BoardNodeKind::NeedsYou,
                    label: "Needs you".into(),
                    error: None,
                    lead: Some("ws:lead".into()),
                },
                BoardRow {
                    task_id: "TASK-1.2".into(),
                    title: "Second".into(),
                    kind: BoardNodeKind::Queued,
                    label: "Ready - queued".into(),
                    error: None,
                    lead: None,
                },
            ],
        }],
        approvals: if approvals {
            vec![BoardApproval {
                thread: "ws:lead".into(),
                card: "r1".into(),
                title: "First".into(),
                message: "Two scenarios.".into(),
            }]
        } else {
            Vec::new()
        },
    }
}

#[test]
fn the_board_round_trips_and_a_snapshot_without_it_is_unchanged() {
    let with = Message::StateSnapshot(snapshot(Some(board(true, vec!["TASK-0".into()], true))));
    let json = serde_json::to_value(&with).unwrap();
    assert_eq!(
        json["content"]["workflow"]["steps"][0]["rows"][0],
        serde_json::json!({"task_id":"TASK-1.1","title":"First","kind":"needs_you","label":"Needs you","lead":"ws:lead"})
    );
    let second = json["content"]["workflow"]["steps"][0]["rows"][1]
        .as_object()
        .unwrap();
    assert!(!second.contains_key("error") && !second.contains_key("lead"));
    let back: Message = serde_json::from_value(json).unwrap();
    assert_eq!(back, with);

    let change = Message::StateChange(StateChange {
        seq: 2,
        base: 1,
        projects: None,
        threads: Vec::new(),
        removed_threads: Vec::new(),
        thread_order: None,
        transcript: None,
        cards: None,
        mcp_waits: None,
        queue: None,
        merge_queue: None,
        limits: None,
        intent: None,
        workflow: Some(board(false, Vec::new(), false)),
    });
    let json = serde_json::to_value(&change).unwrap();
    let workflow = json["content"]["workflow"].as_object().unwrap();
    assert!(!workflow.contains_key("attention") && !workflow.contains_key("approvals"));
    assert!(
        !json["content"]["workflow"]["steps"][0]
            .as_object()
            .unwrap()
            .contains_key("after")
    );
    let back: Message = serde_json::from_value(json).unwrap();
    assert_eq!(back, change);

    let text = r#"{"type":"state_snapshot","content":{"seq":1,"projects":[],"threads":[]}}"#;
    let plain: Message = serde_json::from_str(text).unwrap();
    assert_eq!(plain, Message::StateSnapshot(snapshot(None)));
    assert_eq!(serde_json::to_string(&plain).unwrap(), text);
}
