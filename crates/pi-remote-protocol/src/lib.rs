//! The pi-gui remote protocol: pairing, handshake, session encryption and the messages of the phone and the desktop.

mod envelope;
mod handshake;
mod keys;
mod payload;
mod registry;
mod rng;
mod session;

pub use envelope::{
    Card, CardClose, EntryKind, Hello, HelloReply, Message, Project, QuestionEntry, SectionPage,
    StateChange, StateSnapshot, TaskThread, ThreadAction, ThreadStatus, ThreadSummary,
    TranscriptEntry, TranscriptPage, VersionRange,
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
pub const SUPPORTED_VERSIONS: VersionRange = VersionRange { min: 1, max: 1 };
