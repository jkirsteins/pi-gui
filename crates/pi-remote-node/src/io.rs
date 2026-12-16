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
    /// The bridge's saved phones (`SavedPhones`) as JSON. None means none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub saved: Option<String>,
    /// How long a pairing secret is valid. None means 300000.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pairing_ttl_ms: Option<u32>,
}

/// A paired phone, or one that awaits confirmation. `key` is its Noise public key, unpadded base64url.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct PhoneRecord {
    pub key: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[typeshare(serialized_as = "number")]
    pub paired_at_ms: u64,
    #[typeshare(serialized_as = "number")]
    pub last_seen_ms: u64,
    /// The phone's relay id, derived from its pairing secret. None for older records.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub relay_id: Option<String>,
}

/// How far the relay connection has got.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RelayStatus {
    Connecting,
    Connected,
    Reconnecting,
    Unreachable,
    /// Signed in to a relay that reports no handover `version`.
    Outdated,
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
    CancelPairing {
        /// The phone id of a pairing code to cancel.
        phone: String,
    },
    Confirm {
        device: String,
    },
    Revoke {
        device: String,
    },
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
    /// The JSON of the bridge's `SavedPhones`, sent each time it changes.
    Saved {
        saved: String,
    },
    /// The `PIR:...` pairing text, the milliseconds until its secret expires and its phone id.
    Pairing {
        payload: String,
        expires_in_ms: u32,
        /// The phone id of the secret.
        phone_id: String,
    },
}
