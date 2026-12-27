use serde::{Deserialize, Serialize};
use typeshare::typeshare;

/// What main gives the bridge at start. Keys are unpadded base64url.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BridgeConfig {
    /// The URL of the relay.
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
    /// The phone's Noise public key, unpadded base64url.
    pub key: String,
    /// The phone's display name, when it sent one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// When the phone paired, in milliseconds since 1970.
    #[typeshare(serialized_as = "number")]
    pub paired_at_ms: u64,
    /// When the phone was last connected, in milliseconds since 1970.
    #[typeshare(serialized_as = "number")]
    pub last_seen_ms: u64,
    /// The phone's relay id, derived from its pairing secret. None for older records.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub relay_id: Option<String>,
    /// The phone's APNs device token, lowercase hex, when it sent one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub push_token: Option<String>,
}

/// How far the relay connection has got.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RelayStatus {
    /// The bridge is connecting to the relay.
    Connecting,
    /// The bridge is connected to the relay.
    Connected,
    /// The bridge lost the relay and tries again.
    Reconnecting,
    /// The relay could not be reached.
    Unreachable,
    /// Signed in to a relay that reports no handover `version`.
    Outdated,
}

/// An event for the bridge.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum BridgeInput {
    /// Start the bridge.
    Start,
    /// The WebSocket opened.
    Opened {
        /// The conn.
        conn: u32,
    },
    /// A text frame arrived.
    Text {
        /// The conn.
        conn: u32,
        /// The text.
        text: String,
    },
    /// A binary frame arrived.
    Binary {
        /// The conn.
        conn: u32,
        /// The frame, as base64.
        bytes: String,
    },
    /// The WebSocket closed.
    Closed {
        /// The conn.
        conn: u32,
        /// The code.
        code: u16,
    },
    /// A timer fired.
    Timer {
        /// The id of the timer.
        id: u32,
    },
    /// The computer woke up.
    Resume,
    /// The JSON of a `pi_remote_protocol::Message`.
    Send {
        /// The JSON of the message.
        message: String,
    },
    /// Create a pairing code.
    CreatePairing,
    /// Cancel a pairing code.
    CancelPairing {
        /// The phone id of a pairing code to cancel.
        phone: String,
    },
    /// Confirm a phone that waits for approval.
    Confirm {
        /// The key of the phone.
        device: String,
    },
    /// Revoke a phone.
    Revoke {
        /// The key of the phone.
        device: String,
    },
    /// Ask the relay to push a notification for a thread to the confirmed phone.
    Push {
        /// The thread id.
        thread: String,
        /// The notification title.
        title: String,
        /// The notification body.
        body: String,
        /// The card the notification can answer, if any.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        quick: Option<PushQuickAnswer>,
    },
    /// Tell the bridge the current badge count and the threads that stopped waiting.
    Badge {
        /// The number of threads waiting for the user.
        count: u32,
        /// The ids of threads that stopped waiting, to dismiss from the phone.
        done: Vec<String>,
    },
}

/// The card a push can answer: the thread that owns it, its request id and its options.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct PushQuickAnswer {
    /// The owner thread id.
    pub thread: String,
    /// The request id of the card.
    pub card: String,
    /// The options, in order.
    pub options: Vec<String>,
}

/// What the bridge wants done. The first five are for the JS shell, the rest go to main.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum BridgeOutput {
    /// Open a WebSocket to the URL.
    Connect {
        /// The conn.
        conn: u32,
        /// The url.
        url: String,
    },
    /// Send a text frame.
    SendText {
        /// The conn.
        conn: u32,
        /// The text.
        text: String,
    },
    /// Send a binary frame.
    SendBinary {
        /// The conn.
        conn: u32,
        /// The frame, as base64.
        bytes: String,
    },
    /// Close the WebSocket.
    Close {
        /// The conn.
        conn: u32,
    },
    /// Start a timer.
    Timer {
        /// The id of the timer.
        id: u32,
        /// The delay in milliseconds.
        ms: u32,
    },
    /// The relay status changed.
    Status {
        /// The status.
        status: RelayStatus,
    },
    /// The phone connected or left.
    Phone {
        /// Whether connected.
        connected: bool,
        /// The protocol version of the phone's session; set only while connected.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        version: Option<u16>,
    },
    /// The JSON of the decrypted `pi_remote_protocol::Message`.
    Received {
        /// The JSON of the message.
        message: String,
    },
    /// The JSON of the bridge's `SavedPhones`, sent each time it changes.
    Saved {
        /// The JSON of the saved phones.
        saved: String,
    },
    /// The `PIR:...` pairing text, the milliseconds until its secret expires and its phone id.
    Pairing {
        /// The pairing text.
        payload: String,
        /// The milliseconds until the pairing secret expires.
        expires_in_ms: u32,
        /// The phone id of the secret.
        phone_id: String,
    },
}
