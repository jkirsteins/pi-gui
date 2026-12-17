//! The pi-gui remote protocol: pairing, handshake, session encryption and the messages of the phone and the desktop.

mod envelope;
mod handshake;
mod keys;
mod payload;
mod registry;
mod rng;
mod session;

pub use envelope::{
    Card, CardClose, EntryKind, Hello, HelloReply, ImagePage, ImageSource, Message, Project,
    QuestionEntry, SectionPage, StateChange, StateSnapshot, TaskThread, ThreadAction, ThreadStatus,
    ThreadSummary, ToolCall, TranscriptEntry, TranscriptPage, VersionRange,
};
pub use handshake::{
    Accepted, Incompatible, Initiator, InitiatorError, Refusal, Response, initiate,
    initiate_with_name, respond,
};
pub use keys::{PairingSecret, PublicKey, StaticKeypair};
pub use payload::{PairingPayload, PayloadError};
pub use registry::DeviceRegistry;
pub use session::{FrameError, Session};

/// The protocol versions this build supports.
pub const SUPPORTED_VERSIONS: VersionRange = VersionRange { min: 1, max: 2 };

/// The first protocol version that has image messages.
pub const IMAGES_SINCE_VERSION: u16 = 2;

/// The most bytes of one image the desktop sends.
pub const MAX_IMAGE_BYTES: u32 = 4_194_304;
