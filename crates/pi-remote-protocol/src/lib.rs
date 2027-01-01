//! The pi-gui remote protocol: pairing, handshake, session encryption and the messages of the phone and the desktop.

mod envelope;
mod handshake;
mod keys;
mod notice;
mod payload;
mod registry;
mod rng;
mod session;

pub use envelope::{
    BacklogComment, BacklogCriterion, BacklogList, BacklogProblem, BacklogProblemKind,
    BacklogProject, BacklogTask, BacklogTaskDetail, BaseFolder, BoardApproval, BoardAttention,
    BoardNodeKind, BoardRow, BoardStep, Card, CardClose, DecidedBy, DecisionEntry, DecisionPick,
    DecisionRow, DecisionType, DecisionValue, EntryKind, Hello, HelloReply, ImagePage, ImageSource,
    IntentKind, LimitLine, LimitTone, McpSignInLink, McpWait, McpWaitAction, McpWaitState,
    MergeActivity, MergeEntry, MergeLane, Message, ModelChoice, ModelRef, PauseAction, Project,
    ProjectAction, QuestionEntry, QueuedMessage, QuietKind, QuietMark, RedirectUrl, RunOutput,
    RunState, Script, ScriptGroup, ScriptList, SectionPage, StartEnvironment, StartKind,
    StateChange, StateSnapshot, TaskThread, ThreadAction, ThreadIntent, ThreadPause, ThreadStatus,
    ThreadSummary, ToolCall, TranscriptEntry, TranscriptPage, UploadKind, VersionRange,
    WorkflowBoard,
};
pub use handshake::{
    Accepted, Incompatible, Initiator, InitiatorError, Refusal, Response, initiate,
    initiate_with_name, respond,
};
pub use keys::{PairingSecret, PublicKey, StaticKeypair};
pub use notice::{
    NOTICE_BODY_CHARS, NOTICE_TITLE_CHARS, Notice, NoticeQuickAnswer, SEALED_NOTICE_MAX_CHARS,
    open_notice, seal_notice,
};
pub use payload::{PairingPayload, PayloadError};
pub use registry::DeviceRegistry;
pub use session::{FrameError, Session};

/// The protocol versions this build supports.
pub const SUPPORTED_VERSIONS: VersionRange = VersionRange { min: 1, max: 20 };

/// The first protocol version that has image messages.
pub const IMAGES_SINCE_VERSION: u16 = 2;

/// The most bytes of one image the desktop sends without being asked with `large`; below version 18
/// the most it sends at all.
pub const MAX_IMAGE_BYTES: u32 = 4_194_304;

/// The first protocol version that has upload messages and attachment ids.
pub const UPLOADS_SINCE_VERSION: u16 = 3;

/// The first protocol version that has `start_thread` and project icons.
pub const NEW_THREAD_SINCE_VERSION: u16 = 4;

/// The first protocol version that has project commands, script lists and run output.
pub const PROJECT_ACTIONS_SINCE_VERSION: u16 = 5;

/// The first protocol version that has New thread options, start picks and start uploads.
pub const NEW_THREAD_OPTIONS_SINCE_VERSION: u16 = 6;

/// The first protocol version that has thread model options and the set model and set thinking level actions.
pub const THREAD_MODEL_SINCE_VERSION: u16 = 7;

/// The first protocol version whose desktop answers a repeated `start_thread` id with the first answer.
pub const START_RETRY_SINCE_VERSION: u16 = 8;

/// The first protocol version that has the `archive` thread action.
pub const ARCHIVE_SINCE_VERSION: u16 = 9;

/// The first protocol version that has the backlog messages.
pub const BACKLOG_SINCE_VERSION: u16 = 10;

/// The first protocol version that has the New project messages.
pub const NEW_PROJECT_SINCE_VERSION: u16 = 11;

/// The first protocol version that has the queue actions.
pub const QUEUE_SINCE_VERSION: u16 = 12;

/// The first protocol version that has decision entries and decision settings.
pub const DECISIONS_SINCE_VERSION: u16 = 13;

/// The first protocol version that has the merge queue and its actions.
pub const MERGE_QUEUE_SINCE_VERSION: u16 = 14;

/// The first protocol version that has the Sub-thread cards decision type. A desktop now sends
/// that type only in decision entries saved under it.
pub const SUBTHREAD_CARDS_SINCE_VERSION: u16 = 15;

/// The first protocol version whose command id of a send, steer or queue is the message id, and
/// whose transcript entries carry it.
pub const MESSAGE_ID_SINCE_VERSION: u16 = 16;

/// The first protocol version that has MCP waits and their actions.
pub const MCP_WAITS_SINCE_VERSION: u16 = 17;

/// The first protocol version whose desktop sends an image over `MAX_IMAGE_BYTES` only when asked
/// with `large`, sends phone-sized copies and takes several page requests of one image at once.
pub const LARGE_IMAGES_SINCE_VERSION: u16 = 18;

/// The first protocol version that has the `pause` and `resume` thread actions.
pub const PAUSE_SINCE_VERSION: u16 = 19;

/// The first protocol version whose command id of `answer` is the id of the answer and of the
/// message its text becomes, so a desktop answers a repeated id like the first one.
pub const ANSWER_ID_SINCE_VERSION: u16 = 20;

/// The most bytes of one uploaded attachment.
pub const MAX_UPLOAD_BYTES: u32 = 26_214_400;

/// The most bytes of one upload chunk, before base64.
pub const UPLOAD_CHUNK_BYTES: u32 = 48_000;

/// After this many chunks of an upload, the desktop sends an acknowledgement.
pub const UPLOAD_ACK_EVERY: u32 = 8;
