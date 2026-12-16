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
    pub items: Vec<ItemView>,
    pub has_older: bool,
    pub loading_older: bool,
    pub composer: ComposerView,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ViewModel {
    pub connection: ConnectionView,
    pub pairing_error: Option<PairingError>,
    pub stale: bool,
    pub screen: ScreenView,
    pub banner: BannerView,
    pub projects: Vec<ProjectView>,
    pub thread: Option<ThreadView>,
}

#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ScreenView {
    Starting,
    Pairing { busy: bool },
    Threads,
}

#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum BannerTone {
    Neutral,
    Good,
    Warning,
    Error,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BannerView {
    pub title: String,
    pub detail: Option<String>,
    pub tone: BannerTone,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ToolRowView {
    pub index: u32,
    pub label: String,
    pub running: bool,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ItemView {
    Message {
        index: u32,
        kind: EntryKindView,
        streaming: bool,
        text: String,
    },
    Tools {
        summary: String,
        running: bool,
        tools: Vec<ToolRowView>,
    },
}

const READ_ONLY: &str = "Showing the last view. It is read-only.";

fn banner_of(title: &str, detail: Option<&str>, tone: BannerTone) -> BannerView {
    BannerView {
        title: title.to_owned(),
        detail: detail.map(str::to_owned),
        tone,
    }
}

pub fn banner(state: &ConnectionView, stale: bool) -> BannerView {
    use BannerTone::{Error, Good, Neutral, Warning};
    match state {
        ConnectionView::Starting => banner_of("Starting", None, Neutral),
        ConnectionView::Unpaired => banner_of(
            "Not paired",
            Some("Pair with the code from pi-gui Settings on your Mac."),
            Neutral,
        ),
        ConnectionView::Connecting => banner_of("Connecting", None, Neutral),
        ConnectionView::Online if stale => banner_of(
            "Waiting for the desktop",
            Some("If pi-gui asks, allow this phone."),
            Neutral,
        ),
        ConnectionView::Online => banner_of("Online", None, Good),
        ConnectionView::DesktopOffline => banner_of("Desktop offline", Some(READ_ONLY), Warning),
        ConnectionView::Reconnecting { attempt: 0 } => {
            banner_of("Reconnecting", Some(READ_ONLY), Warning)
        }
        ConnectionView::Reconnecting { attempt } => banner_of(
            &format!("Reconnecting (attempt {attempt})"),
            Some(READ_ONLY),
            Warning,
        ),
        ConnectionView::InUseElsewhere { retrying: true } => banner_of(
            "In use elsewhere",
            Some("Another phone is using this desktop. Retrying."),
            Warning,
        ),
        ConnectionView::InUseElsewhere { retrying: false } => banner_of(
            "In use elsewhere",
            Some("This phone is connected in another place. Open the app again to retry."),
            Warning,
        ),
        ConnectionView::Incompatible { phone, desktop } => {
            let advice = if desktop.min > phone.max {
                "Update this app. It speaks"
            } else {
                "Update pi-gui on your Mac. This app speaks"
            };
            banner_of(
                "Update needed",
                Some(&format!(
                    "{advice} protocol {} to {}, and the desktop speaks {} to {}.",
                    phone.min, phone.max, desktop.min, desktop.max
                )),
                Error,
            )
        }
        ConnectionView::Revoked => banner_of(
            "Access revoked",
            Some("The desktop removed this phone. Pair again."),
            Error,
        ),
        ConnectionView::Demo => banner_of("Demo", Some("No desktop is connected."), Neutral),
    }
}
