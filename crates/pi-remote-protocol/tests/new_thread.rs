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
            kind: StartKind::Freeform,
            text: "Build it".into(),
            model: None,
            thinking_level: None,
            attachments: vec![],
        },
        r#"{"type":"start_thread","content":{"id":"c1","project":"p","environment":"worktree","kind":"freeform","text":"Build it"}}"#,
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
            offers_process: true,
            icon: Some("abc".into()),
            offers_run: false,
            offers_remove_worktree: false,
        },
        r#"{"id":"p","name":"P","offers_worktree":true,"offers_process":true,"icon":"abc"}"#,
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
            large: false,
        },
        r#"{"type":"image_request","content":{"thread":"","image":{"type":"project_icon","content":{"project":"p","icon":"abc"}},"offset":0,"attempt":1}}"#,
    );
    round_trip(
        &Project {
            id: "p".into(),
            name: "P".into(),
            offers_worktree: false,
            offers_process: false,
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
    let start = |kind: &str| {
        let json = format!(
            r#"{{"type":"start_thread","content":{{"id":"c1","project":"p","environment":"worktree","kind":"{kind}","text":"Build it"}}}}"#
        );
        match serde_json::from_str::<Message>(&json).unwrap() {
            Message::StartThread { kind, .. } => kind,
            other => panic!("unexpected {other:?}"),
        }
    };
    assert_eq!(start("spec"), StartKind::Lifecycle);
    assert_eq!(
        serde_json::to_string(&StartKind::Lifecycle).unwrap(),
        r#""spec""#
    );
    assert_eq!(start("plan"), StartKind::Unknown);
    let old: Project =
        serde_json::from_str(r#"{"id":"p","name":"P","offers_task_kind":true}"#).unwrap();
    assert!(!old.offers_process && !old.offers_worktree);
}

#[test]
fn new_thread_options_and_start_uploads_have_the_documented_json() {
    round_trip(
        &Message::NewThreadOptionsRequest {
            project: "p".into(),
        },
        r#"{"type":"new_thread_options_request","content":{"project":"p"}}"#,
    );
    round_trip(
        &Message::NewThreadOptions {
            project: "p".into(),
            models: vec![ModelChoice {
                provider: "anthropic".into(),
                model: "claude-x".into(),
                label: "Claude X".into(),
            }],
            default_model: Some(ModelRef {
                provider: "anthropic".into(),
                model: "claude-x".into(),
            }),
            thinking_levels: vec!["low".into(), "high".into()],
            default_thinking_level: Some("high".into()),
        },
        r#"{"type":"new_thread_options","content":{"project":"p","models":[{"provider":"anthropic","model":"claude-x","label":"Claude X"}],"default_model":{"provider":"anthropic","model":"claude-x"},"thinking_levels":["low","high"],"default_thinking_level":"high"}}"#,
    );
    round_trip(
        &Message::NewThreadOptions {
            project: "p".into(),
            models: vec![],
            default_model: None,
            thinking_levels: vec![],
            default_thinking_level: None,
        },
        r#"{"type":"new_thread_options","content":{"project":"p"}}"#,
    );
    round_trip(
        &Message::StartThread {
            id: "c1".into(),
            project: "p".into(),
            environment: StartEnvironment::Local,
            kind: StartKind::Lifecycle,
            text: String::new(),
            model: Some(ModelRef {
                provider: "anthropic".into(),
                model: "claude-x".into(),
            }),
            thinking_level: Some("low".into()),
            attachments: vec!["c1-0".into(), "c1-1".into()],
        },
        r#"{"type":"start_thread","content":{"id":"c1","project":"p","environment":"local","kind":"spec","text":"","model":{"provider":"anthropic","model":"claude-x"},"thinking_level":"low","attachments":["c1-0","c1-1"]}}"#,
    );
    round_trip(
        &Message::StartThread {
            id: "c1".into(),
            project: "p".into(),
            environment: StartEnvironment::Worktree,
            kind: StartKind::Freeform,
            text: "Build it".into(),
            model: None,
            thinking_level: None,
            attachments: vec![],
        },
        r#"{"type":"start_thread","content":{"id":"c1","project":"p","environment":"worktree","kind":"freeform","text":"Build it"}}"#,
    );
    round_trip(
        &Message::UploadStart {
            upload: "c1-0".into(),
            command: "c1".into(),
            thread: None,
            kind: UploadKind::Image,
            name: "a.png".into(),
            size: 3,
        },
        r#"{"type":"upload_start","content":{"upload":"c1-0","command":"c1","kind":"image","name":"a.png","size":3}}"#,
    );
    round_trip(
        &Message::UploadStart {
            upload: "c1-0".into(),
            command: "c1".into(),
            thread: Some("t".into()),
            kind: UploadKind::File,
            name: "n.txt".into(),
            size: 3,
        },
        r#"{"type":"upload_start","content":{"upload":"c1-0","command":"c1","thread":"t","kind":"file","name":"n.txt","size":3}}"#,
    );
}
