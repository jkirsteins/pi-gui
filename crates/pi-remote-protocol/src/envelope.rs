use serde::{Deserialize, Serialize};
use typeshare::typeshare;

/// An inclusive range of protocol versions a peer supports.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
pub struct VersionRange {
    /// The lowest protocol version.
    pub min: u16,
    /// The highest protocol version.
    pub max: u16,
}

/// The payload of the first handshake message, sent by the phone.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Hello {
    /// The protocol versions the phone supports.
    pub versions: VersionRange,
    /// The one-time secret from the pairing code, sent only when pairing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pairing_secret: Option<String>,
    /// The phone's display name, sent only when pairing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

/// The payload of the desktop's handshake reply.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum HelloReply {
    /// The desktop accepted the phone.
    Accepted {
        /// The protocol version both sides will use.
        version: u16,
    },
    /// The two sides share no protocol version.
    Incompatible {
        /// The versions the desktop supports.
        versions: VersionRange,
    },
    /// The desktop refused the phone.
    Refused,
}

/// A project that groups threads.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Project {
    /// The project id.
    pub id: String,
    /// The project name.
    pub name: String,
}

/// The run state of a thread.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ThreadStatus {
    /// The thread is not running.
    Idle,
    /// The thread is running.
    Running,
    /// The last run of the thread failed.
    Failed,
}

/// One row of the thread list.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ThreadSummary {
    /// The thread id.
    pub id: String,
    /// The id of the project the thread belongs to.
    pub project_id: String,
    /// The thread title.
    pub title: String,
    /// The run state of the thread.
    pub status: ThreadStatus,
    /// The lifecycle stage, when the thread has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stage: Option<String>,
    /// The backlog task the thread works on, when it has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub backlog_task: Option<String>,
    /// Whether the thread waits for the user.
    pub needs_you: bool,
}

/// Who wrote a transcript entry.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EntryKind {
    /// An entry the user wrote.
    User,
    /// An entry the assistant wrote.
    Assistant,
    /// An entry of a tool call.
    Tool,
}

/// One numbered entry of a thread transcript.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct TranscriptEntry {
    /// The position of the entry in the transcript.
    pub index: u32,
    /// Who wrote the entry.
    pub kind: EntryKind,
    /// The text of the entry.
    pub text: String,
    /// Whether the entry is still being written.
    pub streaming: bool,
}

/// A run of transcript entries; `entries[i].index == start + i`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct TranscriptPage {
    /// The id of the thread the page belongs to.
    pub thread: String,
    /// The index of the first entry of the page.
    pub start: u32,
    /// The entries of the page.
    pub entries: Vec<TranscriptEntry>,
}

/// The full projection, sent for every `subscribe`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct StateSnapshot {
    /// The sequence number of this snapshot.
    pub seq: u32,
    /// All projects.
    pub projects: Vec<Project>,
    /// All threads.
    pub threads: Vec<ThreadSummary>,
    /// The transcript page of the subscribed thread, when there is one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transcript: Option<TranscriptPage>,
}

/// A numbered change that applies to the push numbered `base`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct StateChange {
    /// The sequence number of this change.
    pub seq: u32,
    /// The sequence number of the state this change applies to.
    pub base: u32,
    /// The new project list, when it changed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub projects: Option<Vec<Project>>,
    /// The threads that were added or changed.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub threads: Vec<ThreadSummary>,
    /// The ids of the threads that were removed.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub removed_threads: Vec<String>,
    /// The new thread order, when it changed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thread_order: Option<Vec<String>>,
    /// A new transcript page, when one is needed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transcript: Option<TranscriptPage>,
}

/// What the phone asks a thread to do.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum ThreadAction {
    /// Send text to the thread.
    Send {
        /// The text to send.
        text: String,
    },
    /// Steer the running thread.
    Steer {
        /// The text to steer the running thread with.
        text: String,
    },
    /// Queue text for the next turn.
    Queue {
        /// The text to queue for the next turn.
        text: String,
    },
    /// Stop the running thread.
    Stop,
}

/// A message sent through an open session.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum Message {
    /// Tells whether the sender is online.
    Presence {
        /// Whether the sender is online.
        online: bool,
    },
    /// Chooses the thread whose transcript the phone follows.
    Subscribe {
        /// The thread to follow, or none to follow no thread.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thread: Option<String>,
    },
    /// The full state of the desktop.
    StateSnapshot(StateSnapshot),
    /// A change to the state of the desktop.
    StateChange(StateChange),
    /// Asks for an earlier page of a transcript.
    PageRequest {
        /// The thread whose transcript is requested.
        thread: String,
        /// The index the requested page must end before.
        before: u32,
    },
    /// A page of a transcript.
    TranscriptPage(TranscriptPage),
    /// A command the phone sends for a thread.
    Command {
        /// The id that ties the result to the command.
        id: String,
        /// The thread the command is for.
        thread: String,
        /// What to do with the thread.
        action: ThreadAction,
    },
    /// The desktop's answer to a command.
    CommandResult {
        /// The id of the command.
        id: String,
        /// Whether the command worked.
        ok: bool,
        /// Why the command failed.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },
    /// Registers the phone for push notifications.
    PushRegistration {
        /// The push token of the phone.
        token: String,
    },
}
