//! Tests for the thread summary's wire form.

use pi_remote_protocol::{CiWaiting, ThreadStatus, ThreadSummary};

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
        ci_waiting: None,
        workflow_thread: None,
        workflow_archived: false,
        workflow_threads: Vec::new(),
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

#[derive(serde::Deserialize)]
#[allow(dead_code, reason = "fields exist only to be deserialized")]
struct OldSummary {
    id: String,
    project_id: String,
    title: String,
    status: ThreadStatus,
    needs_you: bool,
}

#[derive(serde::Deserialize)]
#[allow(dead_code, reason = "fields exist only to be deserialized")]
struct OldSnapshot {
    seq: u32,
    projects: Vec<serde_json::Value>,
    threads: Vec<OldSummary>,
}

#[test]
fn thread_summary_ci_waiting_round_trips_and_old_readers_ignore_it() {
    for (value, wire) in [(CiWaiting::Own, "own"), (CiWaiting::RolledUp, "rolled_up")] {
        let full = ThreadSummary {
            ci_waiting: Some(value),
            ..summary()
        };
        let json = serde_json::to_value(&full).unwrap();
        assert_eq!(json["ci_waiting"], wire);
        let back: ThreadSummary = serde_json::from_value(json).unwrap();
        assert_eq!(back, full);
    }

    let json = serde_json::to_value(summary()).unwrap();
    assert!(json.get("ci_waiting").is_none());

    let old: ThreadSummary = serde_json::from_str(
        r#"{"id":"t","project_id":"p","title":"T","status":"idle","needs_you":false}"#,
    )
    .unwrap();
    assert_eq!(old.ci_waiting, None);

    let snapshot: OldSnapshot = serde_json::from_str(
        r#"{"seq":1,"projects":[],"threads":[{"id":"t","project_id":"p","title":"T","status":"idle","needs_you":false,"ci_waiting":"rolled_up"}]}"#,
    )
    .unwrap();
    assert_eq!(snapshot.threads.len(), 1);
}
