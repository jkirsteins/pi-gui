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

/// A message sent through an open session.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum Message {
    Presence { online: bool },
    StateSnapshot { seq: u32 },
    StateChange { seq: u32 },
    Command { id: String },
    CommandResult { id: String, ok: bool },
    PushRegistration { token: String },
}
