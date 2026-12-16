use data_encoding::BASE64URL_NOPAD;
use pi_remote_protocol::{PublicKey, StaticKeypair};
use serde::{Deserialize, Serialize};

/// The key the relay accepted for this phone. `Apple` holds the base64url App Attest key id.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub(crate) enum RelayKey {
    Apple(String),
    Dev,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub(crate) struct Credentials {
    pub relay_url: String,
    pub room_id: String,
    pub phone_id: String,
    pub desktop_key: PublicKey,
    pub phone_key: String,
    #[serde(default)]
    pub relay_key: Option<RelayKey>,
}

impl Credentials {
    pub fn new(
        relay_url: &str,
        room_id: &str,
        phone_id: &str,
        desktop_key: PublicKey,
        phone_key: [u8; 32],
        relay_key: Option<RelayKey>,
    ) -> Self {
        Self {
            relay_url: relay_url.to_owned(),
            room_id: room_id.to_owned(),
            phone_id: phone_id.to_owned(),
            desktop_key,
            phone_key: BASE64URL_NOPAD.encode(&phone_key),
            relay_key,
        }
    }

    pub fn encode(&self) -> Vec<u8> {
        serde_json::to_vec(self).expect("credentials always serialize")
    }

    pub fn decode(bytes: &[u8]) -> Option<Self> {
        let creds: Self = serde_json::from_slice(bytes).ok()?;
        creds.private_key()?;
        Some(creds)
    }

    fn private_key(&self) -> Option<[u8; 32]> {
        BASE64URL_NOPAD
            .decode(self.phone_key.as_bytes())
            .ok()?
            .try_into()
            .ok()
    }

    pub fn keypair(&self) -> StaticKeypair {
        StaticKeypair::from_private(self.private_key().expect("checked in decode"))
    }

    pub fn url(&self) -> String {
        socket_url(&self.relay_url, &self.room_id, &self.phone_id)
    }
}

pub(crate) fn socket_url(relay_url: &str, room_id: &str, phone_id: &str) -> String {
    let base = relay_url.strip_suffix('/').unwrap_or(relay_url);
    format!("{base}/v1/rooms/{room_id}/phone/{phone_id}")
}
