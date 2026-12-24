//! Tests for the thread summary's wire form.

use pi_remote_protocol::{ThreadStatus, ThreadSummary};

fn summary() -> ThreadSummary {
    ThreadSummary {
        id: "t".into(),
        project_id: "p".into(),
        title: "T".into(),
        status: ThreadStatus::Idle,
        stage: None,
        backlog_task: None,
        model: None,
        thinking_level: None,
        needs_you: false,
        task_lead: None,
        task_threads: Vec::new(),
        rolled_up_running: false,
        workflow_thread: None,
        workflow_archived: false,
        workflow_threads: Vec::new(),
        workflow_progress: None,
    }
}

#[test]
fn thread_summary_model_and_thinking_level_are_optional() {
    let json = serde_json::to_value(summary()).unwrap();
    assert!(json.get("model").is_none());
    assert!(json.get("thinking_level").is_none());

    let old: ThreadSummary = serde_json::from_str(
        r#"{"id":"t","project_id":"p","title":"T","status":"idle","needs_you":false}"#,
    )
    .unwrap();
    assert_eq!(old, summary());

    let full = ThreadSummary {
        model: Some("claude-bridge:claude-opus-5-5".into()),
        thinking_level: Some("high".into()),
        ..summary()
    };
    let json = serde_json::to_value(&full).unwrap();
    assert_eq!(json["model"], "claude-bridge:claude-opus-5-5");
    assert_eq!(json["thinking_level"], "high");
    let back: ThreadSummary = serde_json::from_value(json).unwrap();
    assert_eq!(back, full);
}
