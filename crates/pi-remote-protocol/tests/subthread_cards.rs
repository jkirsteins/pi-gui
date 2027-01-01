//! Tests for the Sub-thread cards decision type and the raising thread's label of protocol version 15.
//! A desktop no longer sends the type in a row; the phone must still read it from an older desktop.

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
    assert_eq!(json(&DecisionType::SubthreadCard), r#""subthread_card""#);
    let row = DecisionRow {
        decision_type: DecisionType::SubthreadCard,
        label: "Sub-thread cards".into(),
        value: DecisionValue::Ask,
        pinned: false,
    };
    assert_eq!(
        json(&row),
        r#"{"decision_type":"subthread_card","label":"Sub-thread cards","value":"ask"}"#
    );

    let card = Card {
        id: "q1".into(),
        thread: "w:r".into(),
        subtask: None,
        from: Some("Reviewer".into()),
        heading: "Allow a forced git command?".into(),
        options: vec!["Allow once".into(), "Refuse".into()],
        close: CardClose::Dismiss,
    };
    assert_eq!(
        json(&card),
        r#"{"id":"q1","thread":"w:r","from":"Reviewer","heading":"Allow a forced git command?","options":["Allow once","Refuse"],"close":"dismiss"}"#
    );
    let plain = Card { from: None, ..card };
    assert_eq!(
        json(&plain),
        r#"{"id":"q1","thread":"w:r","heading":"Allow a forced git command?","options":["Allow once","Refuse"],"close":"dismiss"}"#
    );

    let question = QuestionEntry {
        id: "q1".into(),
        subtask: None,
        from: Some("Reviewer".into()),
        outcome: Some("Allow once".into()),
        sections: vec![],
    };
    assert_eq!(
        json(&question),
        r#"{"id":"q1","from":"Reviewer","outcome":"Allow once"}"#
    );
    let unlabelled = QuestionEntry {
        from: None,
        ..question
    };
    assert_eq!(json(&unlabelled), r#"{"id":"q1","outcome":"Allow once"}"#);

    assert_eq!(SUPPORTED_VERSIONS.max, 20);
    assert_eq!(SUBTHREAD_CARDS_SINCE_VERSION, 15);
}
