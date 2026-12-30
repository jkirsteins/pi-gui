use crate::envelope::{Hello, HelloReply, VersionRange};
use crate::keys::{PairingSecret, PublicKey, StaticKeypair};
use crate::registry::DeviceRegistry;
use crate::rng::{PROLOGUE, builder};
use crate::session::Session;
use data_encoding::BASE64URL_NOPAD;

const BUF: usize = 65535;

/// Both version ranges of a handshake that found no common version.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Incompatible {
    /// The versions this side supports.
    pub local: VersionRange,
    /// The versions the other side supports.
    pub remote: VersionRange,
}

/// Why the desktop refused a handshake.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refusal {
    /// The handshake messages did not verify.
    Handshake,
    /// The two sides share no protocol version.
    Incompatible(Incompatible),
    /// The phone is not paired.
    UnknownDevice(PublicKey),
    /// The phone was revoked.
    RevokedDevice(PublicKey),
    /// The pairing secret is wrong or expired.
    InvalidPairingSecret(PublicKey),
}

/// A handshake the desktop accepted.
#[derive(Debug)]
pub struct Accepted {
    /// The encrypted session.
    pub session: Session,
    /// The phone's public key.
    pub device: PublicKey,
    /// Whether this handshake paired the phone.
    pub paired: bool,
    /// The phone's display name, when it sent one.
    pub name: Option<String>,
    /// The relay phone id derived from the pairing secret, set only when `paired`.
    pub phone_id: Option<String>,
}

/// The desktop's answer to a first message: bytes to send back (if any) and the result.
#[derive(Debug)]
pub struct Response {
    /// The handshake reply to send to the phone, when there is one.
    pub reply: Option<Vec<u8>>,
    /// Whether the desktop accepted the phone.
    pub outcome: Result<Accepted, Refusal>,
}

/// Why a handshake failed on the phone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InitiatorError {
    /// The handshake messages did not verify.
    Handshake,
    /// The two sides share no protocol version.
    Incompatible(Incompatible),
    /// The desktop refused the phone.
    Refused,
}

/// The phone's side of a handshake, waiting for the desktop's reply.
pub struct Initiator {
    state: snow::HandshakeState,
    versions: VersionRange,
}

impl std::fmt::Debug for Initiator {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Initiator")
            .field("versions", &self.versions)
            .finish_non_exhaustive()
    }
}

/// Starts a handshake as the phone.
///
/// # Errors
///
/// Returns [`InitiatorError::Handshake`] when the Noise handshake cannot start.
pub fn initiate(
    keypair: &StaticKeypair,
    desktop: &PublicKey,
    versions: VersionRange,
    pairing_secret: Option<&PairingSecret>,
    seed: [u8; 32],
) -> Result<(Initiator, Vec<u8>), InitiatorError> {
    initiate_with_name(keypair, desktop, versions, pairing_secret, None, seed)
}

/// Starts a handshake as the phone and sends its display name.
///
/// # Errors
///
/// Returns [`InitiatorError::Handshake`] when the Noise handshake cannot start.
///
/// # Panics
///
/// Never in practice: the hello message always serializes.
pub fn initiate_with_name(
    keypair: &StaticKeypair,
    desktop: &PublicKey,
    versions: VersionRange,
    pairing_secret: Option<&PairingSecret>,
    name: Option<&str>,
    seed: [u8; 32],
) -> Result<(Initiator, Vec<u8>), InitiatorError> {
    let mut state = builder(seed)
        .local_private_key(&keypair.private_bytes())
        .and_then(|b| b.remote_public_key(&desktop.0))
        .and_then(|b| b.prologue(PROLOGUE))
        .and_then(snow::Builder::build_initiator)
        .map_err(|_| InitiatorError::Handshake)?;
    let hello = Hello {
        versions,
        pairing_secret: pairing_secret.map(|s| BASE64URL_NOPAD.encode(&s.0)),
        name: name.map(str::to_owned),
    };
    let payload = serde_json::to_vec(&hello).expect("a hello always serializes");
    let mut out = vec![0u8; BUF];
    let n = state
        .write_message(&payload, &mut out)
        .map_err(|_| InitiatorError::Handshake)?;
    out.truncate(n);
    Ok((Initiator { state, versions }, out))
}

impl Initiator {
    /// Finishes the handshake with the desktop's reply.
    ///
    /// # Errors
    ///
    /// Returns an [`InitiatorError`] when the reply does not verify, the desktop refused the phone,
    /// or the two sides share no protocol version.
    pub fn finish(mut self, reply: &[u8]) -> Result<Session, InitiatorError> {
        let mut out = vec![0u8; BUF];
        let n = self
            .state
            .read_message(reply, &mut out)
            .map_err(|_| InitiatorError::Handshake)?;
        let parsed: HelloReply =
            serde_json::from_slice(&out[..n]).map_err(|_| InitiatorError::Handshake)?;
        match parsed {
            HelloReply::Refused => Err(InitiatorError::Refused),
            HelloReply::Incompatible { versions } => {
                Err(InitiatorError::Incompatible(Incompatible {
                    local: self.versions,
                    remote: versions,
                }))
            }
            HelloReply::Accepted { version } => {
                if version < self.versions.min || version > self.versions.max {
                    return Err(InitiatorError::Handshake);
                }
                let transport = self
                    .state
                    .into_transport_mode()
                    .map_err(|_| InitiatorError::Handshake)?;
                Ok(Session::new(transport, version))
            }
        }
    }
}

fn common_version(local: VersionRange, remote: VersionRange) -> Option<u16> {
    let low = local.min.max(remote.min);
    let high = local.max.min(remote.max);
    (low <= high).then_some(high)
}

fn decode_secret(text: &str) -> Option<PairingSecret> {
    let bytes = BASE64URL_NOPAD.decode(text.as_bytes()).ok()?;
    Some(PairingSecret(bytes.try_into().ok()?))
}

/// Answers a handshake as the desktop.
///
/// # Panics
///
/// Never in practice: a completed IK handshake always reveals the initiator's 32-byte static key.
pub fn respond(
    keypair: &StaticKeypair,
    versions: VersionRange,
    registry: &mut DeviceRegistry,
    now_ms: u64,
    seed: [u8; 32],
    first: &[u8],
) -> Response {
    let failed = || Response {
        reply: None,
        outcome: Err(Refusal::Handshake),
    };
    let Ok(mut state) = builder(seed)
        .local_private_key(&keypair.private_bytes())
        .and_then(|b| b.prologue(PROLOGUE))
        .and_then(snow::Builder::build_responder)
    else {
        return failed();
    };
    let mut payload = vec![0u8; BUF];
    let Ok(n) = state.read_message(first, &mut payload) else {
        return failed();
    };
    let Ok(hello) = serde_json::from_slice::<Hello>(&payload[..n]) else {
        return failed();
    };
    let device = PublicKey(
        state
            .get_remote_static()
            .and_then(|k| k.try_into().ok())
            .expect("IK reveals the initiator's 32-byte static key"),
    );

    registry.drop_expired(now_ms);

    let mut paired = false;
    let mut phone_id = None;
    let refusal = if let Some(version) = common_version(versions, hello.versions) {
        if registry.is_revoked(&device) {
            Err(Refusal::RevokedDevice(device))
        } else if let Some(text) = &hello.pairing_secret {
            match decode_secret(text) {
                Some(secret) if registry.take_pairing(&secret) => {
                    registry.add_known(device);
                    paired = true;
                    phone_id = Some(secret.phone_id());
                    Ok(version)
                }
                _ => Err(Refusal::InvalidPairingSecret(device)),
            }
        } else if registry.is_known(&device) {
            Ok(version)
        } else {
            Err(Refusal::UnknownDevice(device))
        }
    } else {
        Err(Refusal::Incompatible(Incompatible {
            local: versions,
            remote: hello.versions,
        }))
    };

    let reply = match &refusal {
        Ok(version) => HelloReply::Accepted { version: *version },
        Err(Refusal::Incompatible(_)) => HelloReply::Incompatible { versions },
        Err(_) => HelloReply::Refused,
    };
    let json = serde_json::to_vec(&reply).expect("a reply always serializes");
    let mut out = vec![0u8; BUF];
    let n = state
        .write_message(&json, &mut out)
        .expect("a small reply fits in a Noise message");
    out.truncate(n);

    let outcome = match refusal {
        Ok(version) => {
            let transport = state
                .into_transport_mode()
                .expect("the handshake is finished after the reply");
            Ok(Accepted {
                session: Session::new(transport, version),
                device,
                paired,
                name: hello.name,
                phone_id,
            })
        }
        Err(refusal) => Err(refusal),
    };
    Response {
        reply: Some(out),
        outcome,
    }
}
