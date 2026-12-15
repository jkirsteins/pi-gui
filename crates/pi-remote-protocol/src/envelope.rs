use serde::{Deserialize, Serialize};
use typeshare::typeshare;

/// An inclusive range of protocol versions a peer supports.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
pub struct VersionRange {
    pub min: u16,
    pub max: u16,
}

/// The payload of the first handshake message, sent by the phone.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Hello {
    pub versions: VersionRange,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pairing_secret: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

/// The payload of the desktop's handshake reply.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum HelloReply {
    Accepted { version: u16 },
    Incompatible { versions: VersionRange },
    Refused,
}

/// A project that groups threads.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Project {
    pub id: String,
    pub name: String,
}

/// The run state of a thread.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ThreadStatus {
    Idle,
    Running,
    Failed,
}

/// One row of the thread list.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ThreadSummary {
    pub id: String,
    pub project_id: String,
    pub title: String,
    pub status: ThreadStatus,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stage: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub backlog_task: Option<String>,
    pub needs_you: bool,
}

/// Who wrote a transcript entry.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EntryKind {
    User,
    Assistant,
    Tool,
}

/// One numbered entry of a thread transcript.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct TranscriptEntry {
    pub index: u32,
    pub kind: EntryKind,
    pub text: String,
    pub streaming: bool,
}

/// A run of transcript entries; `entries[i].index == start + i`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct TranscriptPage {
    pub thread: String,
    pub start: u32,
    pub entries: Vec<TranscriptEntry>,
}

/// The full projection, sent for every `subscribe`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct StateSnapshot {
    pub seq: u32,
    pub projects: Vec<Project>,
    pub threads: Vec<ThreadSummary>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transcript: Option<TranscriptPage>,
}

/// A numbered change that applies to the push numbered `base`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct StateChange {
    pub seq: u32,
    pub base: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub projects: Option<Vec<Project>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub threads: Vec<ThreadSummary>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub removed_threads: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thread_order: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transcript: Option<TranscriptPage>,
}

/// What the phone asks a thread to do.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum ThreadAction {
    Send { text: String },
    Steer { text: String },
    Queue { text: String },
    Stop,
}

/// A message sent through an open session.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum Message {
    Presence {
        online: bool,
    },
    Subscribe {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thread: Option<String>,
    },
    StateSnapshot(StateSnapshot),
    StateChange(StateChange),
    PageRequest {
        thread: String,
        before: u32,
    },
    TranscriptPage(TranscriptPage),
    Command {
        id: String,
        thread: String,
        action: ThreadAction,
    },
    CommandResult {
        id: String,
        ok: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },
    PushRegistration {
        token: String,
    },
}
