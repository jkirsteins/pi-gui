use crate::keys::{PairingSecret, PublicKey};
use data_encoding::BASE32_NOPAD;

const PREFIX: &str = "PIR:";
const FORMAT: u8 = 1;

/// What the desktop shows in a QR code and the phone scans once.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PairingPayload {
    /// The URL of the relay.
    pub relay_url: String,
    /// The id of the room on the relay.
    pub room_id: String,
    /// The desktop's public key.
    pub desktop_key: PublicKey,
    /// The one-time pairing secret.
    pub secret: PairingSecret,
}

/// Why a pairing payload could not be built or read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PayloadError {
    /// The relay URL is not valid.
    InvalidRelayUrl,
    /// The room id is not valid.
    InvalidRoomId,
    /// The text is not a pairing payload.
    Malformed,
}

fn valid_url_len(len: usize) -> bool {
    (1..=200).contains(&len)
}

fn valid_room_id(room: &[u8]) -> bool {
    (1..=64).contains(&room.len())
        && room
            .iter()
            .all(|b| b.is_ascii_alphanumeric() || *b == b'-' || *b == b'_')
}

impl PairingPayload {
    /// Encodes the payload as text for a QR code.
    ///
    /// # Errors
    ///
    /// Returns [`PayloadError::InvalidRelayUrl`] or [`PayloadError::InvalidRoomId`] when a length or
    /// the room id is not valid.
    #[allow(
        clippy::cast_possible_truncation,
        reason = "valid_room_id and valid_url_len bound both lengths below 256"
    )]
    pub fn encode(&self) -> Result<String, PayloadError> {
        let url = self.relay_url.as_bytes();
        let room = self.room_id.as_bytes();
        if !valid_url_len(url.len()) {
            return Err(PayloadError::InvalidRelayUrl);
        }
        if !valid_room_id(room) {
            return Err(PayloadError::InvalidRoomId);
        }
        let mut bytes = vec![FORMAT];
        bytes.extend_from_slice(&self.desktop_key.0);
        bytes.extend_from_slice(&self.secret.0);
        bytes.push(room.len() as u8);
        bytes.extend_from_slice(room);
        bytes.push(url.len() as u8);
        bytes.extend_from_slice(url);
        Ok(format!("{PREFIX}{}", BASE32_NOPAD.encode(&bytes)))
    }

    /// Decodes the text of a QR code.
    ///
    /// # Errors
    ///
    /// Returns a [`PayloadError`] when the text is not a valid pairing payload.
    ///
    /// # Panics
    ///
    /// Never in practice: `take` checks the length before the fixed-size conversions.
    pub fn decode(text: &str) -> Result<Self, PayloadError> {
        let body = text.strip_prefix(PREFIX).ok_or(PayloadError::Malformed)?;
        let bytes = BASE32_NOPAD
            .decode(body.as_bytes())
            .map_err(|_| PayloadError::Malformed)?;
        let mut rest = bytes.as_slice();
        let mut take = |n: usize| -> Result<&[u8], PayloadError> {
            if rest.len() < n {
                return Err(PayloadError::Malformed);
            }
            let (head, tail) = rest.split_at(n);
            rest = tail;
            Ok(head)
        };
        if take(1)?[0] != FORMAT {
            return Err(PayloadError::Malformed);
        }
        let desktop_key = PublicKey(take(32)?.try_into().expect("32 bytes"));
        let secret = PairingSecret(take(16)?.try_into().expect("16 bytes"));
        let room_len = take(1)?[0] as usize;
        let room = take(room_len)?.to_vec();
        let url_len = take(1)?[0] as usize;
        let url = take(url_len)?.to_vec();
        if !rest.is_empty() {
            return Err(PayloadError::Malformed);
        }
        if !valid_room_id(&room) {
            return Err(PayloadError::InvalidRoomId);
        }
        if !valid_url_len(url.len()) {
            return Err(PayloadError::InvalidRelayUrl);
        }
        Ok(Self {
            relay_url: String::from_utf8(url).map_err(|_| PayloadError::InvalidRelayUrl)?,
            room_id: String::from_utf8(room).expect("room id is ASCII"),
            desktop_key,
            secret,
        })
    }
}
