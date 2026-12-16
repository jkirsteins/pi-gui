//! Tests for static keys and device checks.

mod common;
use common::forged::{forged_first, torsion_twin};
use common::*;
use pi_remote_protocol::*;

fn assert_refused(desktop: &StaticKeypair, registry: &mut DeviceRegistry, first: &[u8], seed: u8) {
    let before = registry.clone();
    let response = respond(desktop, ALL, registry, 1_000, [seed; 32], first);
    assert!(response.reply.is_none());
    assert!(matches!(response.outcome, Err(Refusal::Handshake)));
    assert_eq!(*registry, before);
}

#[test]
fn forged_phone_keys_are_refused() {
    let desktop = keypair(2);
    let mut registry = DeviceRegistry::new();
    registry.add_pairing(secret(9), 61_000);
    let first = forged_first(
        [0xAA; 32],
        [0; 32],
        true,
        &desktop.public,
        Some(&secret(9)),
        4,
    );
    assert_refused(&desktop, &mut registry, &first, 3);

    let phone = keypair(7);
    let mut registry = DeviceRegistry::new();
    pair(&phone, &desktop, &mut registry, &secret(10));
    registry.revoke(&phone.public);
    registry.add_pairing(secret(11), 61_000);
    let mut high_bit = phone.public.0;
    high_bit[31] |= 0x80;
    for twin in [high_bit, torsion_twin(phone.public.0)] {
        let first = forged_first(
            phone.private_bytes(),
            twin,
            false,
            &desktop.public,
            Some(&secret(11)),
            4,
        );
        assert_refused(&desktop, &mut registry, &first, 5);
    }
}

#[test]
fn initiate_refuses_an_invalid_desktop_key() {
    let (phone, desktop) = (keypair(1), keypair(2));
    let mut high_bit = desktop.public.0;
    high_bit[31] |= 0x80;
    for key in [[0; 32], high_bit, torsion_twin(desktop.public.0)] {
        let result = initiate(&phone, &PublicKey(key), ALL, None, [5; 32]);
        assert_eq!(result.err(), Some(InitiatorError::Handshake));
    }
}
