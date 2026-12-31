//! Tests for the merge queue, its approved line on thread summaries and its two actions.

use pi_remote_protocol::{
    MERGE_QUEUE_SINCE_VERSION, MergeActivity, MergeEntry, MergeLane, Message, StateChange,
    StateSnapshot, ThreadAction, ThreadStatus, ThreadSummary,
};

fn round_trip(message: &Message) -> String {
    let json = serde_json::to_string(message).unwrap();
    assert_eq!(&serde_json::from_str::<Message>(&json).unwrap(), message);
    json
}

fn summary(merge_status: Option<&str>) -> ThreadSummary {
    serde_json::from_str::<ThreadSummary>(&format!(
        r#"{{"id":"w1:a","project_id":"w1","title":"A","status":"idle","needs_you":false{}}}"#,
        merge_status
            .map(|text| format!(r#","merge_status":"{text}""#))
            .unwrap_or_default()
    ))
    .unwrap()
}

#[test]
#[allow(
    clippy::too_many_lines,
    reason = "one test covers every documented JSON of the change"
)]
fn merge_queue_and_its_actions_have_the_documented_json() {
    let leave = Message::Command {
        id: "c1".into(),
        thread: "w1:a".into(),
        action: ThreadAction::LeaveMergeQueue,
    };
    assert_eq!(
        round_trip(&leave),
        r#"{"type":"command","content":{"id":"c1","thread":"w1:a","action":{"type":"leave_merge_queue"}}}"#
    );
    let resume = Message::ResumeMergeLane {
        id: "c2".into(),
        lane: "acme/old:jk".into(),
    };
    assert_eq!(
        round_trip(&resume),
        r#"{"type":"resume_merge_lane","content":{"id":"c2","lane":"acme/old:jk"}}"#
    );

    let lane = MergeLane {
        id: "acme/widgets:jk".into(),
        label: "acme/widgets into jk".into(),
        activity: MergeActivity::Active,
        paused_text: None,
        entries: vec![
            MergeEntry {
                thread: "w1:a".into(),
                title: "A".into(),
                position: Some(1),
                head: true,
                step_text: "Updating the branch".into(),
                step_since: "2026-12-26T10:00:00.000Z".into(),
            },
            MergeEntry {
                thread: "w1:e".into(),
                title: "E".into(),
                position: None,
                head: false,
                step_text: "Fixing CI".into(),
                step_since: "2026-12-26T09:00:00.000Z".into(),
            },
        ],
    };
    let thread = ThreadSummary {
        status: ThreadStatus::Idle,
        merge_status: Some("Approved for merge - updating with base".into()),
        ..summary(None)
    };
    let snapshot = Message::StateSnapshot(StateSnapshot {
        seq: 1,
        projects: vec![],
        threads: vec![thread.clone()],
        transcript: None,
        cards: vec![],
        mcp_waits: Vec::new(),
        queue: vec![],
        merge_queue: vec![lane.clone()],
        limits: vec![],
        intent: None,
        workflow: None,
    });
    let json = round_trip(&snapshot);
    assert!(
        json.contains(
            r#""merge_queue":[{"id":"acme/widgets:jk","label":"acme/widgets into jk","activity":"active","entries":[{"thread":"w1:a","title":"A","position":1,"head":true,"step_text":"Updating the branch","step_since":"2026-12-26T10:00:00.000Z"},{"thread":"w1:e","title":"E","head":false,"step_text":"Fixing CI","step_since":"2026-12-26T09:00:00.000Z"}]}]"#
        ),
        "{json}"
    );
    assert!(
        json.contains(r#""merge_status":"Approved for merge - updating with base""#),
        "{json}"
    );
    assert!(
        !serde_json::to_string(&summary(None))
            .unwrap()
            .contains("merge_status")
    );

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
        queue: None,
        merge_queue: Some(vec![]),
        limits: None,
        intent: None,
        workflow: None,
    });
    assert!(round_trip(&change).contains(r#""merge_queue":[]"#));

    let paused = MergeLane {
        id: "acme/old:jk".into(),
        label: "acme/old into jk".into(),
        activity: MergeActivity::Paused,
        paused_text: Some("Paused after 3 ejects in a row".into()),
        entries: vec![],
    };
    let json = serde_json::to_string(&paused).unwrap();
    assert!(json.contains(r#""activity":"paused""#), "{json}");
    assert!(
        json.contains(r#""paused_text":"Paused after 3 ejects in a row""#),
        "{json}"
    );
    assert!(
        !serde_json::to_string(&lane)
            .unwrap()
            .contains("paused_text")
    );
    assert_eq!(serde_json::from_str::<MergeLane>(&json).unwrap(), paused);

    let empty = Message::StateSnapshot(StateSnapshot {
        seq: 1,
        projects: vec![],
        threads: vec![],
        transcript: None,
        cards: vec![],
        mcp_waits: Vec::new(),
        queue: vec![],
        merge_queue: vec![],
        limits: vec![],
        intent: None,
        workflow: None,
    });
    assert!(!round_trip(&empty).contains("merge_queue"));

    assert_eq!(MERGE_QUEUE_SINCE_VERSION, 14);
}
