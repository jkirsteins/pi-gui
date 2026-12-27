//! Tests for the Sub-thread cards decision type and the raising thread's label of protocol version 15.

use pi_remote_protocol::{
    Card, CardClose, DecisionRow, DecisionType, DecisionValue, QuestionEntry,
    SUBTHREAD_CARDS_SINCE_VERSION, SUPPORTED_VERSIONS,
};
use serde::{Serialize, de::DeserializeOwned};
use std::fmt::Debug;

/// The exact JSON of a value, which must parse back equal.
fn json<T: Serialize + DeserializeOwned + PartialEq + Debug>(value: &T) -> String {
    let text = serde_json::to_string(value).unwrap();
    assert_eq!(&serde_json::from_str::<T>(&text).unwrap(), value, "{text}");
    text
}

#[test]
fn subthread_cards_and_the_raising_thread_label_have_the_documented_json() {
    let row = DecisionRow {
        decision_type: DecisionType::SubthreadCard,
        label: "Sub-thread cards".into(),
        value: DecisionValue::Lead,
        pinned: false,
    };
    assert_eq!(
        json(&row),
        r#"{"decision_type":"subthread_card","label":"Sub-thread cards","value":"lead"}"#
    );

    let card = Card {
        id: "q1".into(),
        thread: "w1:r".into(),
        subtask: Some("TASK-1.2 Second".into()),
        from: Some("Reviewer".into()),
        heading: "Allow a forced git command?".into(),
        options: vec!["Allow once".into(), "Refuse".into()],
        close: CardClose::Dismiss,
    };
    assert_eq!(
        json(&card),
        r#"{"id":"q1","thread":"w1:r","subtask":"TASK-1.2 Second","from":"Reviewer","heading":"Allow a forced git command?","options":["Allow once","Refuse"],"close":"dismiss"}"#
    );
    let plain = Card {
        subtask: None,
        from: None,
        ..card
    };
    assert_eq!(
        json(&plain),
        r#"{"id":"q1","thread":"w1:r","heading":"Allow a forced git command?","options":["Allow once","Refuse"],"close":"dismiss"}"#
    );

    let question = QuestionEntry {
        id: "q1".into(),
        subtask: None,
        from: Some("Check the log".into()),
        outcome: Some("Allow once".into()),
        sections: vec![],
    };
    assert_eq!(
        json(&question),
        r#"{"id":"q1","from":"Check the log","outcome":"Allow once"}"#
    );
    let old: QuestionEntry = serde_json::from_str(r#"{"id":"q1"}"#).unwrap();
    assert_eq!(old.from, None);

    assert_eq!(SUPPORTED_VERSIONS.max, 15);
    assert_eq!(SUBTHREAD_CARDS_SINCE_VERSION, 15);
}
