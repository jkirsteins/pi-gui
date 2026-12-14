use facet::Facet;
use serde::{Deserialize, Serialize};

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct VersionView {
    pub min: u32,
    pub max: u32,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[repr(C)]
pub enum ConnectionView {
    #[default]
    Starting,
    Unpaired,
    Connecting,
    Online,
    DesktopOffline,
    Reconnecting {
        attempt: u32,
    },
    InUseElsewhere {
        retrying: bool,
    },
    Incompatible {
        phone: VersionView,
        desktop: VersionView,
    },
    Revoked,
    Demo,
}

#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum PairingError {
    InvalidCode,
    Refused,
}

#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ThreadStatusView {
    Idle,
    Running,
    Failed,
}

#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum EntryKindView {
    User,
    Assistant,
    Tool,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ThreadRow {
    pub id: String,
    pub title: String,
    pub status: ThreadStatusView,
    pub stage: Option<String>,
    pub backlog_task: Option<String>,
    pub needs_you: bool,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ProjectView {
    pub id: String,
    pub name: String,
    pub threads: Vec<ThreadRow>,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct EntryView {
    pub index: u32,
    pub kind: EntryKindView,
    pub text: String,
    pub streaming: bool,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ComposerView {
    pub can_send: bool,
    pub can_steer: bool,
    pub can_queue: bool,
    pub can_stop: bool,
    pub pending: bool,
    pub error: Option<String>,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ThreadView {
    pub id: String,
    pub title: String,
    pub status: ThreadStatusView,
    pub entries: Vec<EntryView>,
    pub has_older: bool,
    pub loading_older: bool,
    pub composer: ComposerView,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ViewModel {
    pub connection: ConnectionView,
    pub pairing_error: Option<PairingError>,
    pub stale: bool,
    pub projects: Vec<ProjectView>,
    pub thread: Option<ThreadView>,
}
