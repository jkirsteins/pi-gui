//! Tests for the open thread's queue and the queue actions.

use pi_remote_protocol::{Message, QueuedMessage, StateChange, StateSnapshot, ThreadAction};

fn command(action: ThreadAction) -> Message {
    Message::Command {
        id: "c1".into(),
        thread: "t".into(),
        action,
    }
}

fn action_json(action: ThreadAction) -> String {
    let message = command(action);
    let json = serde_json::to_string(&message).unwrap();
    assert_eq!(serde_json::from_str::<Message>(&json).unwrap(), message);
    json
}

#[test]
fn queue_and_queue_actions_have_the_documented_json() {
    let prefix = r#"{"type":"command","content":{"id":"c1","thread":"t","action":"#;
    assert_eq!(
        action_json(ThreadAction::SteerQueued {
            message: "q1".into()
        }),
        format!(r#"{prefix}{{"type":"steer_queued","content":{{"message":"q1"}}}}}}}}"#)
    );
    assert_eq!(
        action_json(ThreadAction::EditQueued {
            message: "q1".into(),
            text: "new".into()
        }),
        format!(
            r#"{prefix}{{"type":"edit_queued","content":{{"message":"q1","text":"new"}}}}}}}}"#
        )
    );
    assert_eq!(
        action_json(ThreadAction::RemoveQueued {
            message: "q1".into()
        }),
        format!(r#"{prefix}{{"type":"remove_queued","content":{{"message":"q1"}}}}}}}}"#)
    );

    let snapshot = Message::StateSnapshot(StateSnapshot {
        seq: 1,
        projects: vec![],
        threads: vec![],
        transcript: None,
        cards: vec![],
        mcp_waits: Vec::new(),
        queue: vec![QueuedMessage {
            id: "q1".into(),
            text: "hi".into(),
            attachments: 2,
            can_steer: true,
            can_edit: false,
            steering: false,
        }],
        merge_queue: vec![],
        limits: vec![],
        intent: None,
        workflow: None,
    });
    let json = serde_json::to_string(&snapshot).unwrap();
    assert!(
        json.contains(r#""queue":[{"id":"q1","text":"hi","attachments":2,"can_steer":true}]"#),
        "{json}"
    );
    assert_eq!(serde_json::from_str::<Message>(&json).unwrap(), snapshot);

    let change = Message::StateChange(StateChange {
        seq: 2,
        base: 1,
        projects: None,
        threads: vec![],
        removed_threads: vec![],
        thread_order: None,
        transcript: None,
        cards: None,
        mcp_waits: None,
        queue: Some(vec![]),
        merge_queue: None,
        limits: None,
        intent: None,
        workflow: None,
    });
    let json = serde_json::to_string(&change).unwrap();
    assert!(json.contains(r#""queue":[]"#), "{json}");
    assert_eq!(serde_json::from_str::<Message>(&json).unwrap(), change);
}
