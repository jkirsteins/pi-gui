//! Tests for the message ids of protocol version 16.

mod common;
use common::*;
use pi_remote_protocol::{
    ANSWER_ID_SINCE_VERSION, DeviceRegistry, EntryKind, MESSAGE_ID_SINCE_VERSION, Message,
    QueuedMessage, SUPPORTED_VERSIONS, ThreadAction, TranscriptEntry, VersionRange,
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
    assert_eq!(SUPPORTED_VERSIONS, VersionRange { min: 1, max: 20 });
    assert_eq!(MESSAGE_ID_SINCE_VERSION, 16);
}

#[test]
fn answer_ids_have_the_documented_json() {
    assert_eq!(ANSWER_ID_SINCE_VERSION, 20);
    let (phone, desktop) = pair(
        &keypair(1),
        &keypair(2),
        &mut DeviceRegistry::new(),
        &secret(3),
    );
    assert_eq!(phone.version(), 20);
    assert_eq!(desktop.version(), 20);

    let answer = Message::Command {
        id: "m-0123456789abcdef0123456789abcdef".into(),
        thread: "t1".into(),
        action: ThreadAction::Answer {
            card: "c1".into(),
            option: Some(1),
            text: Some("keep it small".into()),
        },
    };
    assert_eq!(
        serde_json::to_string(&answer).unwrap(),
        r#"{"type":"command","content":{"id":"m-0123456789abcdef0123456789abcdef","thread":"t1","action":{"type":"answer","content":{"card":"c1","option":1,"text":"keep it small"}}}}"#
    );

    let mut queued = QueuedMessage {
        id: "m-0123456789abcdef0123456789abcdef".into(),
        text: "hi".into(),
        attachments: 0,
        can_steer: false,
        can_edit: false,
        steering: false,
    };
    assert_eq!(
        serde_json::to_string(&queued).unwrap(),
        r#"{"id":"m-0123456789abcdef0123456789abcdef","text":"hi"}"#
    );
    queued.steering = true;
    let json = serde_json::to_string(&queued).unwrap();
    assert_eq!(
        json,
        r#"{"id":"m-0123456789abcdef0123456789abcdef","text":"hi","steering":true}"#
    );
    assert_eq!(
        serde_json::from_str::<QueuedMessage>(&json).unwrap(),
        queued
    );
}
