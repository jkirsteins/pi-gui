#![allow(
    dead_code,
    reason = "each test crate uses a different part of these helpers"
)]
use pi_remote_protocol::*;

pub mod forged;

use std::sync::atomic::{AtomicU8, Ordering};

static NEXT_SEED: AtomicU8 = AtomicU8::new(100);

pub const ALL: VersionRange = SUPPORTED_VERSIONS;

pub fn keypair(byte: u8) -> StaticKeypair {
    StaticKeypair::from_private([byte; 32])
}

pub fn secret(byte: u8) -> PairingSecret {
    PairingSecret([byte; 16])
}

/// Pairs `phone` with `desktop` using `secret` and returns (phone session, desktop session).
pub fn pair(
    phone: &StaticKeypair,
    desktop: &StaticKeypair,
    registry: &mut DeviceRegistry,
    secret: &PairingSecret,
) -> (Session, Session) {
    registry.add_pairing(*secret, 61_000);
    connect(phone, desktop, registry, Some(secret))
}

pub fn connect(
    phone: &StaticKeypair,
    desktop: &StaticKeypair,
    registry: &mut DeviceRegistry,
    secret: Option<&PairingSecret>,
) -> (Session, Session) {
    let seed = NEXT_SEED.fetch_add(2, Ordering::Relaxed);
    let (init, first) =
        initiate(phone, &desktop.public, ALL, secret, [seed; 32]).expect("initiate");
    let response = respond(desktop, ALL, registry, 1_000, [seed + 1; 32], &first);
    let accepted = response.outcome.expect("handshake accepted");
    let session = init
        .finish(&response.reply.expect("a reply"))
        .expect("phone accepts");
    (session, accepted.session)
}
