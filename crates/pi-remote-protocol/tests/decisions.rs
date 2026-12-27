//! Tests for the decision entries and the decision settings of protocol version 13.

use pi_remote_protocol::{
    DECISIONS_SINCE_VERSION, DecidedBy, DecisionEntry, DecisionPick, DecisionRow, DecisionType,
    DecisionValue, EntryKind, Message, ProjectAction, SUPPORTED_VERSIONS, ThreadAction,
    TranscriptEntry, VersionRange,
};
use serde::{Serialize, de::DeserializeOwned};
use std::fmt::Debug;

/// The exact JSON of a value, which must parse back equal.
fn json<T: Serialize + DeserializeOwned + PartialEq + Debug>(value: &T) -> String {
    let text = serde_json::to_string(value).unwrap();
    assert_eq!(&serde_json::from_str::<T>(&text).unwrap(), value, "{text}");
    text
}

fn row(
    decision_type: DecisionType,
    label: &str,
    value: DecisionValue,
    pinned: bool,
) -> DecisionRow {
    DecisionRow {
        decision_type,
        label: label.into(),
        value,
        pinned,
    }
}

#[test]
#[allow(
    clippy::too_many_lines,
    reason = "one test checks every documented string of the decision messages"
)]
fn decision_messages_have_the_documented_json() {
    let lead = TranscriptEntry {
        index: 3,
        kind: EntryKind::Decision,
        text: r#"Picked "Disk" on "Which store?""#.into(),
        streaming: false,
        question: None,
        images: vec![],
        tool: None,
        worked_ms: None,
        decision: Some(DecisionEntry {
            decision_type: DecisionType::Question,
            label: "Questions".into(),
            decided_by: DecidedBy::Lead,
            subtask: None,
            what: r#"Picked "Disk" on "Which store?""#.into(),
            why: "The spec names disk.".into(),
            cost: "None.".into(),
            impact: "Data survives a restart.".into(),
        }),
        message_id: None,
    };
    assert_eq!(
        json(&lead),
        r#"{"index":3,"kind":"decision","text":"Picked \"Disk\" on \"Which store?\"","streaming":false,"decision":{"decision_type":"question","label":"Questions","decided_by":"lead","what":"Picked \"Disk\" on \"Which store?\"","why":"The spec names disk.","cost":"None.","impact":"Data survives a restart."}}"#
    );

    let workflow = DecisionEntry {
        decision_type: DecisionType::Design,
        label: "Design and plan approval".into(),
        decided_by: DecidedBy::WorkflowLead,
        subtask: Some("TASK-1.2 Second".into()),
        what: "Approved: Approve design: A".into(),
        why: "It matches the epic.".into(),
        cost: "None.".into(),
        impact: "TASK-1.2 starts its build.".into(),
    };
    assert_eq!(
        json(&workflow),
        r#"{"decision_type":"design","label":"Design and plan approval","decided_by":"workflow_lead","subtask":"TASK-1.2 Second","what":"Approved: Approve design: A","why":"It matches the epic.","cost":"None.","impact":"TASK-1.2 starts its build."}"#
    );

    assert_eq!(
        json(&Message::ThreadDecisionsRequest {
            thread: "w:s".into()
        }),
        r#"{"type":"thread_decisions_request","content":{"thread":"w:s"}}"#
    );
    assert_eq!(
        json(&Message::ThreadDecisions {
            thread: "w:s".into(),
            rows: vec![
                row(
                    DecisionType::Question,
                    "Questions",
                    DecisionValue::Ask,
                    false
                ),
                row(DecisionType::Done, "Done", DecisionValue::Lead, true),
            ],
        }),
        r#"{"type":"thread_decisions","content":{"thread":"w:s","rows":[{"decision_type":"question","label":"Questions","value":"ask"},{"decision_type":"done","label":"Done","value":"lead","pinned":true}]}}"#
    );
    assert_eq!(
        json(&Message::ProjectDecisionsRequest {
            project: "p".into()
        }),
        r#"{"type":"project_decisions_request","content":{"project":"p"}}"#
    );
    assert_eq!(
        json(&Message::ProjectDecisions {
            project: "p".into(),
            rows: vec![row(
                DecisionType::Question,
                "Questions",
                DecisionValue::Lead,
                false
            )],
        }),
        r#"{"type":"project_decisions","content":{"project":"p","rows":[{"decision_type":"question","label":"Questions","value":"lead"}]}}"#
    );

    assert_eq!(
        json(&Message::Command {
            id: "c1".into(),
            thread: "w:s".into(),
            action: ThreadAction::SetDecision {
                decision_type: DecisionType::Done,
                value: DecisionPick::Default,
            },
        }),
        r#"{"type":"command","content":{"id":"c1","thread":"w:s","action":{"type":"set_decision","content":{"decision_type":"done","value":"default"}}}}"#
    );
    assert_eq!(
        json(&Message::ProjectCommand {
            id: "c2".into(),
            project: "p".into(),
            action: ProjectAction::SetDecisionDefault {
                decision_type: DecisionType::Merge,
                value: DecisionValue::Lead,
            },
        }),
        r#"{"type":"project_command","content":{"id":"c2","project":"p","action":{"type":"set_decision_default","content":{"decision_type":"merge","value":"lead"}}}}"#
    );

    for (decision_type, name) in [
        (DecisionType::WorkerModel, "worker_model"),
        (DecisionType::TaskKind, "task_kind"),
        (DecisionType::WaiveChecks, "waive_checks"),
        (DecisionType::SubtaskQuestion, "subtask_question"),
    ] {
        assert_eq!(json(&decision_type), format!("\"{name}\""));
    }

    assert_eq!(SUPPORTED_VERSIONS, VersionRange { min: 1, max: 16 });
    assert_eq!(DECISIONS_SINCE_VERSION, 13);
}
