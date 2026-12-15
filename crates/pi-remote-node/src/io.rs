use serde::{Deserialize, Serialize};
use typeshare::typeshare;

/// What main gives the bridge at start. Keys are unpadded base64url.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BridgeConfig {
    pub relay_url: String,
    /// The 32-byte X25519 private key.
    pub noise_key: String,
    /// The 32-byte Ed25519 seed.
    pub relay_key: String,
    /// A `DeviceRegistry` as JSON. None means an empty registry.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub registry: Option<String>,
}

/// How far the relay connection has got.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RelayStatus {
    Connecting,
    Connected,
    Reconnecting,
}

/// An event for the bridge.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum BridgeInput {
    Start,
    Opened {
        conn: u32,
    },
    Text {
        conn: u32,
        text: String,
    },
    Binary {
        conn: u32,
        bytes: String,
    },
    Closed {
        conn: u32,
        code: u16,
    },
    Timer {
        id: u32,
    },
    Resume,
    /// The JSON of a `pi_remote_protocol::Message`.
    Send {
        message: String,
    },
    CreatePairing,
}

/// What the bridge wants done. The first five are for the JS shell, the rest go to main.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum BridgeOutput {
    Connect {
        conn: u32,
        url: String,
    },
    SendText {
        conn: u32,
        text: String,
    },
    SendBinary {
        conn: u32,
        bytes: String,
    },
    Close {
        conn: u32,
    },
    Timer {
        id: u32,
        ms: u32,
    },
    Status {
        status: RelayStatus,
    },
    Phone {
        connected: bool,
    },
    /// The JSON of the decrypted `pi_remote_protocol::Message`.
    Received {
        message: String,
    },
    Registry {
        registry: String,
    },
    /// The `PIR:...` pairing text.
    Pairing {
        payload: String,
    },
}
