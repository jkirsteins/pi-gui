//! Tests for encrypted frames and sessions.

mod common;
use common::*;
use pi_remote_protocol::*;

fn msg(seq: u32) -> Message {
    Message::StateChange(StateChange {
        seq,
        base: seq.saturating_sub(1),
        projects: None,
        threads: vec![],
        removed_threads: vec![],
        thread_order: None,
        transcript: None,
        cards: None,
        mcp_waits: None,
        queue: None,
        merge_queue: None,
        limits: None,
        intent: None,
        workflow: None,
    })
}

fn sessions() -> (Session, Session) {
    pair(
        &keypair(1),
        &keypair(2),
        &mut DeviceRegistry::new(),
        &secret(3),
    )
}

#[test]
fn tampered_frame_is_refused_and_closes_the_session() {
    let (mut phone, mut desktop) = sessions();
    let frame = phone.encrypt(&msg(1)).unwrap();
    let mut tampered = frame.clone();
    tampered[0] ^= 1;
    assert_eq!(desktop.decrypt(&tampered), Err(FrameError::Refused));
    assert_eq!(desktop.decrypt(&frame), Err(FrameError::Closed));
    assert_eq!(desktop.encrypt(&msg(2)), Err(FrameError::Closed));
}

#[test]
fn replayed_and_reordered_frames_are_refused() {
    let (mut phone, mut desktop) = sessions();
    let frame1 = phone.encrypt(&msg(1)).unwrap();
    assert_eq!(desktop.decrypt(&frame1), Ok(msg(1)));
    assert_eq!(desktop.decrypt(&frame1), Err(FrameError::Refused));

    let (mut phone, mut desktop) = sessions();
    let _frame1 = phone.encrypt(&msg(1)).unwrap();
    let frame2 = phone.encrypt(&msg(2)).unwrap();
    assert_eq!(desktop.decrypt(&frame2), Err(FrameError::Refused));
}

#[test]
fn wrongly_keyed_frames_and_replies_are_refused() {
    let (phone_key, desktop_key, other_key) = (keypair(1), keypair(2), keypair(3));

    let mut registry = DeviceRegistry::new();
    let (mut phone_a, _) = pair(&phone_key, &desktop_key, &mut registry, &secret(3));
    let (_, mut desktop_b) = connect(&phone_key, &desktop_key, &mut registry, None);
    let frame = phone_a.encrypt(&msg(1)).unwrap();
    assert_eq!(desktop_b.decrypt(&frame), Err(FrameError::Refused));

    let (init, _) =
        initiate(&phone_key, &desktop_key.public, ALL, None, [5; 32]).expect("initiate");
    let mut other_registry = DeviceRegistry::new();
    other_registry.add_pairing(secret(4), 61_000);
    let (_, first_other) = initiate(
        &phone_key,
        &other_key.public,
        ALL,
        Some(&secret(4)),
        [6; 32],
    )
    .expect("initiate");
    let response = respond(
        &other_key,
        ALL,
        &mut other_registry,
        1_000,
        [7; 32],
        &first_other,
    );
    assert!(response.outcome.is_ok());
    assert_eq!(
        init.finish(&response.reply.unwrap()).err(),
        Some(InitiatorError::Handshake)
    );

    let mut desktop_registry = DeviceRegistry::new();
    desktop_registry.add_pairing(secret(4), 61_000);
    let before = desktop_registry.clone();
    let response = respond(
        &desktop_key,
        ALL,
        &mut desktop_registry,
        1_000,
        [9; 32],
        &first_other,
    );
    assert!(response.reply.is_none());
    assert_eq!(response.outcome.err(), Some(Refusal::Handshake));
    assert_eq!(desktop_registry, before);
}
