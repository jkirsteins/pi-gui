//! Tests that the generated TypeScript and Swift types match the protocol.

use std::collections::{BTreeMap, HashMap};
use typeshare_core::context::{ParseContext, ParseFileContext};
use typeshare_core::language::{Language, Swift, TypeScript};
use typeshare_core::parser::parse;
use typeshare_core::reconcile::reconcile_aliases;

fn generate(language: &mut dyn Language) -> String {
    let source = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/src/envelope.rs"))
        .expect("envelope.rs is readable");
    let parsed = parse(
        &ParseContext::default(),
        ParseFileContext {
            source_code: source,
            crate_name: "pi_remote_protocol".into(),
            file_name: "envelope.rs".into(),
            file_path: "src/envelope.rs".into(),
        },
    )
    .expect("envelope.rs parses")
    .expect("envelope.rs has typeshare items");
    let key = parsed.crate_name.clone();
    let mut files = BTreeMap::from_iter([(key.clone(), parsed)]);
    reconcile_aliases(&mut files);
    let parsed = files.remove(&key).expect("the file is still there");
    assert!(parsed.errors.is_empty(), "{:?}", parsed.errors);
    let mut out = Vec::new();
    language
        .generate_types(&mut out, &HashMap::new(), parsed)
        .expect("types generate");
    String::from_utf8(out).expect("output is UTF-8")
}

#[test]
fn generated_types_match_the_rust_envelope() {
    let typescript = generate(&mut TypeScript {
        no_version_header: true,
        ..Default::default()
    });
    let swift = generate(&mut Swift {
        no_version_header: true,
        prefix: String::new(),
        ..Default::default()
    });
    for needle in [
        "export interface Hello",
        "export type HelloReply",
        "export type Message",
        "\"presence\"",
        "\"state_snapshot\"",
        "\"state_change\"",
        "\"command\"",
        "\"command_result\"",
        "\"push_registration\"",
        "\"subscribe\"",
        "\"page_request\"",
        "\"transcript_page\"",
        "export interface Project",
        "export interface ThreadSummary",
        "export interface BacklogProject",
        "export interface BacklogTask",
        "export interface BacklogList",
        "export interface BacklogTaskDetail",
        "export enum BacklogProblemKind",
        "\"backlog_projects_request\"",
        "\"backlog_watch\"",
        "\"backlog_list\"",
        "\"backlog_task_detail\"",
        "export enum ThreadStatus",
        "export interface TranscriptEntry",
        "export enum EntryKind",
        "export interface TranscriptPage",
        "export interface StateSnapshot",
        "export interface StateChange",
        "export type ThreadAction",
        "\"section_request\"",
        "\"section_page\"",
        "\"answer\"",
        "\"dismiss\"",
        "export interface Card",
        "export enum CardClose",
        "export interface QuestionEntry",
        "export interface SectionPage",
        "export interface ToolCall",
        "export interface ImagePage",
        "export type ImageSource",
        "\"image_request\"",
        "\"image_page\"",
        "\"image_missing\"",
        "export enum UploadKind",
        "\"upload_start\"",
        "\"upload_chunk\"",
        "\"upload_ack\"",
        "\"upload_result\"",
        "attachments?: string[]",
    ] {
        assert!(typescript.contains(needle), "TypeScript lacks {needle}");
    }
    for (file, generated) in [
        ("generated/pi-remote-protocol.ts", typescript),
        ("generated/PiRemoteProtocol.swift", swift),
    ] {
        let path = format!("{}/{file}", env!("CARGO_MANIFEST_DIR"));
        if std::env::var_os("PI_REMOTE_UPDATE_GENERATED").is_some_and(|v| v == "1") {
            std::fs::write(&path, &generated).expect("generated file is writable");
        }
        let committed = std::fs::read_to_string(&path).unwrap_or_default();
        assert!(
            committed == generated,
            "{file} is stale; run PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated"
        );
    }
}

/// JSON as this crate serialized it before cards and question entries existed.
#[test]
fn messages_serialized_before_cards_read_and_write_unchanged() {
    use pi_remote_protocol::{StateChange, StateSnapshot, TranscriptEntry};

    fn round_trip<T: serde::Serialize + serde::de::DeserializeOwned>(json: &str) {
        let value: T = serde_json::from_str(json).expect("old JSON deserializes");
        assert_eq!(serde_json::to_string(&value).expect("serializes"), json);
    }
    round_trip::<TranscriptEntry>(
        r#"{"index":3,"kind":"assistant","text":"hello","streaming":false}"#,
    );
    round_trip::<StateSnapshot>(
        r#"{"seq":1,"projects":[{"id":"p1","name":"pi-gui"}],"threads":[{"id":"t1","project_id":"p1","title":"Add a banner","status":"running","stage":"build","needs_you":false}],"transcript":{"thread":"t1","start":0,"entries":[{"index":0,"kind":"user","text":"hi","streaming":false}]}}"#,
    );
    round_trip::<StateChange>(
        r#"{"seq":2,"base":1,"threads":[{"id":"t1","project_id":"p1","title":"Add a banner","status":"idle","needs_you":true}],"removed_threads":["t2"],"thread_order":["t1"]}"#,
    );
}

#[test]
#[allow(
    clippy::too_many_lines,
    reason = "one literal per field of the summary"
)]
fn thread_summaries_carry_task_fields_and_read_without_them() {
    use pi_remote_protocol::{TaskThread, ThreadStatus, ThreadSummary};

    let base = |id: &str| ThreadSummary {
        id: id.into(),
        project_id: "p1".into(),
        title: "Add a banner".into(),
        status: ThreadStatus::Idle,
        stage: None,
        backlog_task: None,
        needs_you: false,
        model: None,
        thinking_level: None,
        rolled_up_running: false,
        quiet_mark: None,
        task_lead: None,
        task_threads: Vec::new(),
        workflow_thread: None,
        workflow_archived: false,
        workflow_threads: Vec::new(),
        workflow_progress: None,
        merge_status: None,
        disk_size: None,
        pause: None,
        pause_action: None,
    };

    let member = ThreadSummary {
        task_lead: Some("w:lead".into()),
        ..base("t1")
    };
    let json = serde_json::to_string(&member).unwrap();
    assert!(json.contains(r#""task_lead":"w:lead""#));
    assert!(!json.contains("task_threads"));
    assert_eq!(
        serde_json::from_str::<ThreadSummary>(&json).unwrap(),
        member
    );

    let lead = ThreadSummary {
        task_threads: vec![
            TaskThread {
                id: "w:lead".into(),
                label: "Lead".into(),
                status: ThreadStatus::Idle,
                needs_you: false,
                rolled_up_running: false,
                quiet_mark: None,
                provider: None,
            },
            TaskThread {
                id: "w:d".into(),
                label: "Designer".into(),
                status: ThreadStatus::Running,
                needs_you: true,
                rolled_up_running: false,
                quiet_mark: None,
                provider: Some("claude-bridge".into()),
            },
        ],
        ..base("w:lead")
    };
    let json = serde_json::to_string(&lead).unwrap();
    assert!(json.contains(r#""task_threads":["#));
    assert!(json.contains(r#""provider":"claude-bridge""#));
    assert_eq!(json.matches("provider").count(), 1);
    assert!(!json.contains("task_lead"));
    assert_eq!(serde_json::from_str::<ThreadSummary>(&json).unwrap(), lead);

    let flow = ThreadSummary {
        rolled_up_running: true,
        workflow_thread: Some("w:flow".into()),
        workflow_archived: false,
        workflow_threads: vec![
            TaskThread {
                id: "w:flow".into(),
                label: "Workflow".into(),
                status: ThreadStatus::Idle,
                needs_you: false,
                rolled_up_running: false,
                quiet_mark: None,
                provider: None,
            },
            TaskThread {
                id: "w:s1".into(),
                label: "TASK-9.1".into(),
                status: ThreadStatus::Idle,
                needs_you: false,
                rolled_up_running: true,
                quiet_mark: None,
                provider: None,
            },
        ],
        ..base("w:flow")
    };
    let json = serde_json::to_string(&flow).unwrap();
    assert!(json.contains(r#""rolled_up_running":true"#));
    assert!(json.contains(r#""workflow_thread":"w:flow""#));
    assert!(json.contains(r#""workflow_threads":["#));
    assert_eq!(serde_json::from_str::<ThreadSummary>(&json).unwrap(), flow);

    let old =
        r#"{"id":"t1","project_id":"p1","title":"Add a banner","status":"idle","needs_you":false}"#;
    let plain: ThreadSummary = serde_json::from_str(old).unwrap();
    assert!(!plain.rolled_up_running);
    assert_eq!(plain.workflow_thread, None);
    assert!(plain.workflow_threads.is_empty());
    assert_eq!(plain.task_lead, None);
    assert!(plain.task_threads.is_empty());
    assert_eq!(serde_json::to_string(&plain).unwrap(), old);
}

/// The exact JSON of the version 2 additions.
#[test]
fn image_messages_and_entry_fields_have_the_documented_json() {
    use pi_remote_protocol::{
        EntryKind, ImagePage, ImageSource, Message, ToolCall, TranscriptEntry,
    };

    fn round_trip<T: serde::Serialize + serde::de::DeserializeOwned>(json: &str) {
        let value: T = serde_json::from_str(json).expect("JSON deserializes");
        assert_eq!(serde_json::to_string(&value).expect("serializes"), json);
    }
    let file = || ImageSource::File {
        path: "/tmp/a.png".into(),
    };
    let entry = TranscriptEntry {
        index: 4,
        kind: EntryKind::User,
        text: "look".into(),
        streaming: false,
        question: None,
        images: vec!["a.png".into()],
        tool: Some(ToolCall {
            name: "bash".into(),
            failed: true,
            error: Some("raw error".into()),
        }),
        worked_ms: Some(125_000),
        decision: None,
        message_id: None,
    };
    let json = r#"{"index":4,"kind":"user","text":"look","streaming":false,"images":["a.png"],"tool":{"name":"bash","failed":true,"error":"raw error"},"worked_ms":125000}"#;
    assert_eq!(serde_json::to_string(&entry).unwrap(), json);
    round_trip::<TranscriptEntry>(json);

    let attachment = ImageSource::Attachment { entry: 0, index: 0 };
    let request = Message::ImageRequest {
        thread: "t".into(),
        image: attachment,
        offset: 0,
        attempt: 1,
        large: false,
    };
    let json = r#"{"type":"image_request","content":{"thread":"t","image":{"type":"attachment","content":{"entry":0,"index":0}},"offset":0,"attempt":1}}"#;
    assert_eq!(serde_json::to_string(&request).unwrap(), json);
    round_trip::<Message>(json);

    let request = Message::ImageRequest {
        thread: "t".into(),
        image: file(),
        offset: 48_000,
        attempt: 2,
        large: false,
    };
    let json = r#"{"type":"image_request","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.png"}},"offset":48000,"attempt":2}}"#;
    assert_eq!(serde_json::to_string(&request).unwrap(), json);
    round_trip::<Message>(json);

    let page = Message::ImagePage(ImagePage {
        thread: "t".into(),
        image: file(),
        offset: 0,
        total: 3,
        data: "AAEC".into(),
        attempt: 1,
    });
    let json = r#"{"type":"image_page","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.png"}},"offset":0,"total":3,"data":"AAEC","attempt":1}}"#;
    assert_eq!(serde_json::to_string(&page).unwrap(), json);
    round_trip::<Message>(json);

    let missing = Message::ImageMissing {
        thread: "t".into(),
        image: file(),
        offset: 0,
        attempt: 1,
    };
    let json = r#"{"type":"image_missing","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.png"}},"offset":0,"attempt":1}}"#;
    assert_eq!(serde_json::to_string(&missing).unwrap(), json);
    round_trip::<Message>(json);
}

#[test]
fn thread_summaries_carry_workflow_progress_and_read_without_it() {
    use pi_remote_protocol::ThreadSummary;

    let text = "2 of 7 merged - 1 needs you - 1 failed - 1 running";
    let plain_json =
        r#"{"id":"t1","project_id":"p1","title":"Add a banner","status":"idle","needs_you":false}"#;
    let plain: ThreadSummary = serde_json::from_str(plain_json).unwrap();
    assert_eq!(plain.workflow_progress, None);
    assert_eq!(serde_json::to_string(&plain).unwrap(), plain_json);

    let with = ThreadSummary {
        workflow_progress: Some(text.into()),
        ..plain
    };
    let json = serde_json::to_string(&with).unwrap();
    assert!(json.contains(&format!(r#""workflow_progress":"{text}""#)));
    assert_eq!(serde_json::from_str::<ThreadSummary>(&json).unwrap(), with);
}
