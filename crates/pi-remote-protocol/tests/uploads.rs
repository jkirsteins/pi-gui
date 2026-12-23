//! Tests for the upload messages of protocol version 3.

mod common;
use common::*;
use pi_remote_protocol::*;

fn round_trip(message: &Message, json: &str) {
    assert_eq!(serde_json::to_string(message).unwrap(), json);
    assert_eq!(&serde_json::from_str::<Message>(json).unwrap(), message);
}

fn command(attachments: Vec<String>, text: &str) -> Message {
    Message::Command {
        id: "c1".into(),
        thread: "t".into(),
        action: ThreadAction::Send {
            text: text.into(),
            attachments,
        },
    }
}

#[test]
fn upload_messages_have_the_documented_json_and_the_largest_chunk_fits_one_frame() {
    round_trip(
        &Message::UploadStart {
            upload: "c1-0".into(),
            command: "c1".into(),
            thread: Some("t".into()),
            kind: UploadKind::Image,
            name: "a.png".into(),
            size: 100_000,
        },
        r#"{"type":"upload_start","content":{"upload":"c1-0","command":"c1","thread":"t","kind":"image","name":"a.png","size":100000}}"#,
    );
    round_trip(
        &Message::UploadChunk {
            upload: "c1-0".into(),
            offset: 48_000,
            data: "AAEC".into(),
        },
        r#"{"type":"upload_chunk","content":{"upload":"c1-0","offset":48000,"data":"AAEC"}}"#,
    );
    round_trip(
        &Message::UploadAck {
            upload: "c1-0".into(),
            received: 384_000,
        },
        r#"{"type":"upload_ack","content":{"upload":"c1-0","received":384000}}"#,
    );
    round_trip(
        &Message::UploadResult {
            upload: "c1-0".into(),
            ok: true,
            error: None,
        },
        r#"{"type":"upload_result","content":{"upload":"c1-0","ok":true}}"#,
    );
    round_trip(
        &Message::UploadResult {
            upload: "c1-1".into(),
            ok: false,
            error: Some("b.txt: File is larger than 25 MB.".into()),
        },
        r#"{"type":"upload_result","content":{"upload":"c1-1","ok":false,"error":"b.txt: File is larger than 25 MB."}}"#,
    );
    round_trip(
        &command(vec!["c1-0".into(), "c1-1".into()], ""),
        r#"{"type":"command","content":{"id":"c1","thread":"t","action":{"type":"send","content":{"text":"","attachments":["c1-0","c1-1"]}}}}"#,
    );
    round_trip(
        &command(Vec::new(), "hi"),
        r#"{"type":"command","content":{"id":"c1","thread":"t","action":{"type":"send","content":{"text":"hi"}}}}"#,
    );

    let (mut phone, mut desktop) = pair(
        &keypair(1),
        &keypair(2),
        &mut DeviceRegistry::new(),
        &secret(3),
    );
    let chunk = Message::UploadChunk {
        upload: "u".repeat(64),
        offset: 26_214_400,
        data: "A".repeat(48_000 / 3 * 4),
    };
    let frame = phone.encrypt(&chunk).expect("the largest chunk encrypts");
    assert!(frame.len() <= 65_535, "frame is {} bytes", frame.len());
    assert_eq!(desktop.decrypt(&frame), Ok(chunk));

    assert_eq!(UPLOADS_SINCE_VERSION, 3);
    assert_eq!(MAX_UPLOAD_BYTES, 26_214_400);
    assert_eq!(UPLOAD_CHUNK_BYTES, 48_000);
    assert_eq!(UPLOAD_ACK_EVERY, 8);
}
