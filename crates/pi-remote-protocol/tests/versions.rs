//! Tests for protocol version negotiation.

mod common;
use common::*;
use pi_remote_protocol::*;

fn range(min: u16, max: u16) -> VersionRange {
    VersionRange { min, max }
}

#[test]
fn overlapping_ranges_agree_on_the_highest_common_version() {
    let (phone, desktop) = (keypair(1), keypair(2));
    let mut registry = DeviceRegistry::new();
    registry.add_pairing(secret(3), 61_000);
    let (init, first) = initiate(
        &phone,
        &desktop.public,
        range(1, 3),
        Some(&secret(3)),
        [7; 32],
    )
    .expect("initiate");
    let response = respond(&desktop, range(2, 4), &mut registry, 1_000, [8; 32], &first);
    let accepted = response.outcome.expect("accepted");
    let phone_session = init.finish(&response.reply.unwrap()).unwrap();
    assert_eq!(phone_session.version(), 3);
    assert_eq!(accepted.session.version(), 3);

    assert_eq!(SUPPORTED_VERSIONS, range(1, 16));
    assert_eq!(ARCHIVE_SINCE_VERSION, 9);
    assert_eq!(BACKLOG_SINCE_VERSION, 10);
    assert_eq!(NEW_PROJECT_SINCE_VERSION, 11);
    assert_eq!(QUEUE_SINCE_VERSION, 12);
    assert_eq!(DECISIONS_SINCE_VERSION, 13);
    assert_eq!(MERGE_QUEUE_SINCE_VERSION, 14);
    assert_eq!(SUBTHREAD_CARDS_SINCE_VERSION, 15);
    assert_eq!(NEW_THREAD_SINCE_VERSION, 4);
    assert_eq!(PROJECT_ACTIONS_SINCE_VERSION, 5);
    assert_eq!(NEW_THREAD_OPTIONS_SINCE_VERSION, 6);
    assert_eq!(THREAD_MODEL_SINCE_VERSION, 7);
    assert_eq!(START_RETRY_SINCE_VERSION, 8);
    let (phone_session, desktop_session) = pair(
        &keypair(4),
        &desktop,
        &mut DeviceRegistry::new(),
        &secret(5),
    );
    assert_eq!(phone_session.version(), 16);
    assert_eq!(desktop_session.version(), 16);

    let mut registry = DeviceRegistry::new();
    registry.add_pairing(secret(8), 61_000);
    let (init, first) = initiate(
        &keypair(4),
        &desktop.public,
        SUPPORTED_VERSIONS,
        Some(&secret(8)),
        [7; 32],
    )
    .expect("initiate");
    let response = respond(&desktop, range(1, 6), &mut registry, 1_000, [8; 32], &first);
    let accepted = response.outcome.expect("accepted");
    let phone_session = init.finish(&response.reply.unwrap()).unwrap();
    assert_eq!(phone_session.version(), 6);
    assert_eq!(accepted.session.version(), 6);

    let mut registry = DeviceRegistry::new();
    registry.add_pairing(secret(7), 61_000);
    let (init, first) = initiate(
        &keypair(4),
        &desktop.public,
        SUPPORTED_VERSIONS,
        Some(&secret(7)),
        [7; 32],
    )
    .expect("initiate");
    let response = respond(&desktop, range(1, 5), &mut registry, 1_000, [8; 32], &first);
    let accepted = response.outcome.expect("accepted");
    let phone_session = init.finish(&response.reply.unwrap()).unwrap();
    assert_eq!(phone_session.version(), 5);
    assert_eq!(accepted.session.version(), 5);

    let mut registry = DeviceRegistry::new();
    registry.add_pairing(secret(6), 61_000);
    let (init, first) = initiate(
        &keypair(4),
        &desktop.public,
        SUPPORTED_VERSIONS,
        Some(&secret(6)),
        [7; 32],
    )
    .expect("initiate");
    let response = respond(&desktop, range(1, 4), &mut registry, 1_000, [8; 32], &first);
    let accepted = response.outcome.expect("accepted");
    let phone_session = init.finish(&response.reply.unwrap()).unwrap();
    assert_eq!(phone_session.version(), 4);
    assert_eq!(accepted.session.version(), 4);
}

#[test]
fn disjoint_ranges_give_incompatible_version_naming_both_ranges() {
    let (phone, desktop) = (keypair(1), keypair(2));
    let mut registry = DeviceRegistry::new();
    registry.add_pairing(secret(3), 61_000);
    let (init, first) = initiate(
        &phone,
        &desktop.public,
        range(1, 1),
        Some(&secret(3)),
        [7; 32],
    )
    .expect("initiate");
    let response = respond(&desktop, range(2, 3), &mut registry, 1_000, [8; 32], &first);
    let expected = |local, remote| Incompatible { local, remote };
    assert_eq!(
        response.outcome.err(),
        Some(Refusal::Incompatible(expected(range(2, 3), range(1, 1))))
    );
    assert_eq!(
        init.finish(&response.reply.unwrap()).err(),
        Some(InitiatorError::Incompatible(expected(
            range(1, 1),
            range(2, 3)
        )))
    );
    assert!(!registry.is_known(&phone.public));

    let (init, first) = initiate(
        &phone,
        &desktop.public,
        range(1, 2),
        Some(&secret(3)),
        [7; 32],
    )
    .expect("initiate");
    let response = respond(&desktop, range(2, 3), &mut registry, 1_000, [8; 32], &first);
    assert!(response.outcome.expect("secret still usable").paired);
    init.finish(&response.reply.unwrap()).unwrap();
}

#[test]
fn a_relay_cannot_change_the_version_ranges() {
    let mut registry = DeviceRegistry::new();
    registry.add_pairing(secret(3), 61_000);
    let before = registry.clone();
    let (_, mut first) = initiate(
        &keypair(1),
        &keypair(2).public,
        SUPPORTED_VERSIONS,
        Some(&secret(3)),
        [7; 32],
    )
    .expect("initiate");
    *first.last_mut().unwrap() ^= 1;
    let response = respond(
        &keypair(2),
        SUPPORTED_VERSIONS,
        &mut registry,
        1_000,
        [8; 32],
        &first,
    );
    assert!(response.reply.is_none());
    assert!(matches!(response.outcome, Err(Refusal::Handshake)));
    assert_eq!(registry, before);

    let (init, first) = initiate(
        &keypair(1),
        &keypair(2).public,
        SUPPORTED_VERSIONS,
        Some(&secret(3)),
        [9; 32],
    )
    .expect("initiate");
    let response = respond(
        &keypair(2),
        SUPPORTED_VERSIONS,
        &mut registry,
        1_000,
        [10; 32],
        &first,
    );
    assert!(response.outcome.is_ok());
    let mut reply = response.reply.unwrap();
    *reply.last_mut().unwrap() ^= 1;
    assert!(matches!(
        init.finish(&reply),
        Err(InitiatorError::Handshake)
    ));
}
