//! Tests for the thread summary's wire form.

use pi_remote_protocol::{QuietKind, QuietMark, TaskThread, ThreadStatus, ThreadSummary};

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
        quiet_mark: None,
        workflow_thread: None,
        workflow_archived: false,
        workflow_threads: Vec::new(),
        workflow_progress: None,
        merge_status: None,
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
struct OldPill {
    id: String,
    label: String,
    status: ThreadStatus,
    needs_you: bool,
}

#[derive(serde::Deserialize)]
#[allow(dead_code, reason = "fields exist only to be deserialized")]
struct OldSummary {
    id: String,
    project_id: String,
    title: String,
    status: ThreadStatus,
    needs_you: bool,
    #[serde(default)]
    task_threads: Vec<OldPill>,
}

#[derive(serde::Deserialize)]
#[allow(dead_code, reason = "fields exist only to be deserialized")]
struct OldSnapshot {
    seq: u32,
    projects: Vec<serde_json::Value>,
    threads: Vec<OldSummary>,
}

#[test]
fn quiet_marks_round_trip_and_old_readers_ignore_them() {
    let sleeping = ThreadSummary {
        quiet_mark: Some(QuietMark {
            kind: QuietKind::Sleeping,
            rolled_up: false,
            wakes_at: Some("2026-12-24T14:30:00.000Z".into()),
        }),
        ..summary()
    };
    let json = serde_json::to_value(&sleeping).unwrap();
    assert_eq!(
        json["quiet_mark"],
        serde_json::json!({"kind":"sleeping","wakes_at":"2026-12-24T14:30:00.000Z"})
    );
    let back: ThreadSummary = serde_json::from_value(json).unwrap();
    assert_eq!(back, sleeping);

    let pill = TaskThread {
        id: "t".into(),
        label: "Lead".into(),
        status: ThreadStatus::Idle,
        needs_you: false,
        rolled_up_running: false,
        quiet_mark: Some(QuietMark {
            kind: QuietKind::Ci,
            rolled_up: true,
            wakes_at: None,
        }),
        provider: None,
    };
    let json = serde_json::to_value(&pill).unwrap();
    assert_eq!(
        json["quiet_mark"],
        serde_json::json!({"kind":"ci","rolled_up":true})
    );
    let back: TaskThread = serde_json::from_value(json).unwrap();
    assert_eq!(back, pill);

    let none = TaskThread {
        quiet_mark: None,
        ..pill
    };
    assert!(
        serde_json::to_value(&none)
            .unwrap()
            .get("quiet_mark")
            .is_none()
    );
    assert!(
        serde_json::to_value(summary())
            .unwrap()
            .get("quiet_mark")
            .is_none()
    );

    let old: ThreadSummary = serde_json::from_str(
        r#"{"id":"t","project_id":"p","title":"T","status":"idle","needs_you":false}"#,
    )
    .unwrap();
    assert_eq!(old.quiet_mark, None);

    let snapshot: OldSnapshot = serde_json::from_str(
        r#"{"seq":1,"projects":[],"threads":[{"id":"t","project_id":"p","title":"T","status":"idle","needs_you":false,"quiet_mark":{"kind":"ci","rolled_up":true},"task_threads":[{"id":"t","label":"Lead","status":"idle","needs_you":false,"quiet_mark":{"kind":"sleeping","wakes_at":"2026-12-24T14:30:00.000Z"}}]}]}"#,
    )
    .unwrap();
    assert_eq!(snapshot.threads[0].task_threads.len(), 1);
}
