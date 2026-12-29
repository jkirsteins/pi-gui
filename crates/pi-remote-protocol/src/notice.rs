//! Sealed notification text: the desktop seals a thread's title and reason for one paired phone.

use crate::keys::{PublicKey, StaticKeypair};
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{ChaCha20Poly1305, Nonce};
use curve25519_dalek::montgomery::MontgomeryPoint;
use data_encoding::BASE64URL_NOPAD;
use hkdf::Hkdf;
use serde::{Deserialize, Serialize};
use sha2::Sha256;

/// A notification's title and body.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Notice {
    /// The title.
    pub title: String,
    /// The body.
    pub body: String,
    /// The card the notification can answer, if any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quick: Option<NoticeQuickAnswer>,
}

/// The card a notification can answer: the thread that owns it, its request id and its options.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct NoticeQuickAnswer {
    /// The owner thread id.
    pub thread: String,
    /// The request id of the card.
    pub card: String,
    /// The options, in order.
    pub options: Vec<String>,
}

/// The longest sealed value the relay forwards.
pub const SEALED_NOTICE_MAX_CHARS: usize = 3000;

/// Characters kept of a title.
pub const NOTICE_TITLE_CHARS: usize = 80;

/// Characters kept of a body.
pub const NOTICE_BODY_CHARS: usize = 240;

const NONCE_BYTES: usize = 12;
const TAG_BYTES: usize = 16;
const INFO: &[u8] = b"pi-gui-notice-v1";

fn cut(text: &str, limit: usize) -> String {
    if text.chars().count() <= limit {
        return text.to_owned();
    }
    let mut kept: String = text.chars().take(limit - 3).collect();
    kept.push_str("...");
    kept
}

fn cipher(own: &StaticKeypair, peer: &PublicKey) -> ChaCha20Poly1305 {
    let shared = MontgomeryPoint(peer.0).mul_clamped(own.private_bytes());
    let mut key = [0_u8; 32];
    Hkdf::<Sha256>::new(None, &shared.0)
        .expand(INFO, &mut key)
        .expect("32 bytes is a valid HKDF-SHA256 output length");
    ChaCha20Poly1305::new((&key).into())
}

/// Seals `notice`, cut to the limits, for `phone` and `thread`.
///
/// # Panics
///
/// Never in practice: encryption of a short message does not fail.
#[must_use]
pub fn seal_notice(
    desktop: &StaticKeypair,
    phone: &PublicKey,
    thread: &str,
    notice: &Notice,
    nonce: [u8; 12],
) -> String {
    let mut cut_notice = Notice {
        title: cut(&notice.title, NOTICE_TITLE_CHARS),
        body: cut(&notice.body, NOTICE_BODY_CHARS),
        quick: notice.quick.clone(),
    };
    let mut plain = serde_json::to_vec(&cut_notice).expect("a notice always serializes");
    let sealed_chars = ((NONCE_BYTES + plain.len() + TAG_BYTES) * 4).div_ceil(3);
    if sealed_chars > SEALED_NOTICE_MAX_CHARS {
        cut_notice.quick = None;
        plain = serde_json::to_vec(&cut_notice).expect("a notice always serializes");
    }
    let sealed = cipher(desktop, phone)
        .encrypt(
            &Nonce::from(nonce),
            Payload {
                msg: &plain,
                aad: thread.as_bytes(),
            },
        )
        .expect("a short message always encrypts");
    let mut out = nonce.to_vec();
    out.extend_from_slice(&sealed);
    BASE64URL_NOPAD.encode(&out)
}

/// Opens a sealed notice for `thread`, or None.
#[must_use]
pub fn open_notice(
    phone: &StaticKeypair,
    desktop: &PublicKey,
    thread: &str,
    sealed: &str,
) -> Option<Notice> {
    let bytes = BASE64URL_NOPAD.decode(sealed.as_bytes()).ok()?;
    if bytes.len() <= NONCE_BYTES {
        return None;
    }
    let (nonce, body) = bytes.split_at(NONCE_BYTES);
    let nonce: [u8; NONCE_BYTES] = nonce.try_into().ok()?;
    let plain = cipher(phone, desktop)
        .decrypt(
            &Nonce::from(nonce),
            Payload {
                msg: body,
                aad: thread.as_bytes(),
            },
        )
        .ok()?;
    serde_json::from_slice(&plain).ok()
}
