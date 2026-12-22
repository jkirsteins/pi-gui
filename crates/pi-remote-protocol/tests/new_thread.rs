//! Tests for the thread start messages of protocol version 4.

use pi_remote_protocol::*;

fn round_trip<T>(value: &T, json: &str)
where
    T: serde::Serialize + serde::de::DeserializeOwned + PartialEq + std::fmt::Debug,
{
    assert_eq!(serde_json::to_string(value).unwrap(), json);
    assert_eq!(&serde_json::from_str::<T>(json).unwrap(), value);
}

#[test]
fn new_thread_messages_have_the_documented_json_and_older_json_is_unchanged() {
    round_trip(
        &Message::StartThread {
            id: "c1".into(),
            project: "p".into(),
            environment: StartEnvironment::Worktree,
            kind: StartKind::Plan,
            text: "Build it".into(),
        },
        r#"{"type":"start_thread","content":{"id":"c1","project":"p","environment":"worktree","kind":"plan","text":"Build it"}}"#,
    );
    round_trip(
        &Message::CommandResult {
            id: "c1".into(),
            ok: true,
            error: None,
            thread: Some("w:s".into()),
            run: None,
        },
        r#"{"type":"command_result","content":{"id":"c1","ok":true,"thread":"w:s"}}"#,
    );
    round_trip(
        &Project {
            id: "p".into(),
            name: "P".into(),
            offers_worktree: true,
            offers_task_kind: true,
            icon: Some("abc".into()),
            offers_run: false,
            offers_remove_worktree: false,
        },
        r#"{"id":"p","name":"P","offers_worktree":true,"offers_task_kind":true,"icon":"abc"}"#,
    );
    round_trip(
        &Message::ImageRequest {
            thread: String::new(),
            image: ImageSource::ProjectIcon {
                project: "p".into(),
                icon: "abc".into(),
            },
            offset: 0,
            attempt: 1,
        },
        r#"{"type":"image_request","content":{"thread":"","image":{"type":"project_icon","content":{"project":"p","icon":"abc"}},"offset":0,"attempt":1}}"#,
    );
    round_trip(
        &Project {
            id: "p".into(),
            name: "P".into(),
            offers_worktree: false,
            offers_task_kind: false,
            icon: None,
            offers_run: false,
            offers_remove_worktree: false,
        },
        r#"{"id":"p","name":"P"}"#,
    );
    round_trip(
        &Message::CommandResult {
            id: "c1".into(),
            ok: false,
            error: Some("No".into()),
            thread: None,
            run: None,
        },
        r#"{"type":"command_result","content":{"id":"c1","ok":false,"error":"No"}}"#,
    );
}
