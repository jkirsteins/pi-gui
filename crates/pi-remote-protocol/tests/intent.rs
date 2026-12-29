//! Tests for the thread intent's wire form.

use pi_remote_protocol::{IntentKind, Message, StateChange, StateSnapshot, ThreadIntent};

fn snapshot(intent: Option<ThreadIntent>) -> StateSnapshot {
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
        intent,
        workflow: None,
    }
}

#[test]
fn the_intent_round_trips_and_a_snapshot_without_it_is_unchanged() {
    let with = Message::StateSnapshot(snapshot(Some(ThreadIntent {
        kind: IntentKind::Understanding,
        text: "## Goal".into(),
    })));
    let json = serde_json::to_value(&with).unwrap();
    assert_eq!(
        json["content"]["intent"],
        serde_json::json!({"kind":"understanding","text":"## Goal"})
    );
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
        intent: Some(ThreadIntent {
            kind: IntentKind::Empty,
            text: String::new(),
        }),
        workflow: None,
    });
    let json = serde_json::to_value(&change).unwrap();
    assert_eq!(
        json["content"]["intent"],
        serde_json::json!({"kind":"empty"})
    );
    let back: Message = serde_json::from_value(json).unwrap();
    assert_eq!(back, change);

    let text = r#"{"type":"state_snapshot","content":{"seq":1,"projects":[],"threads":[]}}"#;
    let plain: Message = serde_json::from_str(text).unwrap();
    assert_eq!(plain, Message::StateSnapshot(snapshot(None)));
    assert_eq!(serde_json::to_string(&plain).unwrap(), text);
}
