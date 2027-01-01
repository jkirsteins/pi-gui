//! Tests for the list of archived tasks of protocol version 20.

use pi_remote_protocol::{
    ARCHIVE_LIST_SINCE_VERSION, ArchivedTask, Message, SUPPORTED_VERSIONS, VersionRange,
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
fn archive_list_messages_have_the_documented_json() {
    assert_eq!(
        json(&Message::ArchiveRequest),
        r#"{"type":"archive_request"}"#
    );
    assert_eq!(
        json(&Message::ArchiveList {
            tasks: vec![
                ArchivedTask {
                    thread: "t1".into(),
                    title: "[Done] TASK-22: Teal icon".into(),
                    project: "game".into(),
                    epic: Some("TASK-20: New look".into()),
                    archived_at: "2027-01-01T10:00:00.000Z".into(),
                    summary: Some("11 h 48 min - 38 GB".into()),
                    report: vec![
                        "Task closed after 11 h 48 min.".into(),
                        "- Disk space freed: 38 GB".into(),
                    ],
                    cleanup: Some("Deleted three simulators.".into()),
                },
                ArchivedTask {
                    thread: "t2".into(),
                    title: "Notes".into(),
                    project: "game".into(),
                    epic: None,
                    archived_at: "2026-12-30T09:00:00.000Z".into(),
                    summary: None,
                    report: vec![],
                    cleanup: None,
                },
            ],
        }),
        concat!(
            r#"{"type":"archive_list","content":{"tasks":["#,
            r#"{"thread":"t1","title":"[Done] TASK-22: Teal icon","project":"game","epic":"TASK-20: New look","#,
            r#""archived_at":"2027-01-01T10:00:00.000Z","summary":"11 h 48 min - 38 GB","report":["Task closed after 11 h 48 min.","- Disk space freed: 38 GB"],"#,
            r#""cleanup":"Deleted three simulators."},"#,
            r#"{"thread":"t2","title":"Notes","project":"game","archived_at":"2026-12-30T09:00:00.000Z"}"#,
            r#"]}}"#
        )
    );
    assert_eq!(
        json(&Message::ArchiveList { tasks: vec![] }),
        r#"{"type":"archive_list","content":{}}"#
    );
}

#[test]
fn the_archive_list_needs_version_20() {
    assert_eq!(ARCHIVE_LIST_SINCE_VERSION, 20);
    assert_eq!(SUPPORTED_VERSIONS, VersionRange { min: 1, max: 20 });
}
