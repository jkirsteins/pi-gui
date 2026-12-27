//! Tests for the message ids of protocol version 16.

use pi_remote_protocol::{
    EntryKind, MESSAGE_ID_SINCE_VERSION, SUPPORTED_VERSIONS, TranscriptEntry, VersionRange,
};

/// The exact JSON of an entry, which must parse back equal.
fn json(value: &TranscriptEntry) -> String {
    let text = serde_json::to_string(value).unwrap();
    assert_eq!(
        &serde_json::from_str::<TranscriptEntry>(&text).unwrap(),
        value,
        "{text}"
    );
    text
}

#[test]
fn message_ids_have_the_documented_json() {
    let mut entry = TranscriptEntry {
        index: 0,
        kind: EntryKind::User,
        text: "hi".into(),
        streaming: false,
        question: None,
        images: Vec::new(),
        tool: None,
        worked_ms: None,
        decision: None,
        message_id: Some("m-0123456789abcdef0123456789abcdef".into()),
    };
    assert_eq!(
        json(&entry),
        r#"{"index":0,"kind":"user","text":"hi","streaming":false,"message_id":"m-0123456789abcdef0123456789abcdef"}"#
    );
    entry.message_id = None;
    assert_eq!(
        json(&entry),
        r#"{"index":0,"kind":"user","text":"hi","streaming":false}"#
    );
    assert_eq!(SUPPORTED_VERSIONS, VersionRange { min: 1, max: 16 });
    assert_eq!(MESSAGE_ID_SINCE_VERSION, 16);
}
