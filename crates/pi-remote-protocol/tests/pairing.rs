//! Tests for pairing and the handshake.

mod common;
use common::*;
use data_encoding::HEXLOWER;
use pi_remote_protocol::*;

// initiate() at jk 0f0f7a89, before Hello had a name.
const PRE_NAME_FIRST_MESSAGE: &str = "9a901e98b74b375182a19f0c732aba9d2cff0fb949ca9ab04cfda8143228455cc8eb3bb8f8061e9378e72606cd83c70dcd29a873c40003f254258047c938f467d54e32030b4a5276fc697b27da44ed17dda5f8063d9535c64624328069edffc0908db162e3e0ff0f2a4f10e60666f2ca5daad76ca30a0127d6204824e272aec1632b1262496ceb8f78235bb34ffc75a97960365f29452a5abd04209f3c3fe5d59c7f6bcf5d4c087b";

fn hello(id: &str) -> Message {
    Message::Command {
        id: id.into(),
        thread: "t".into(),
        action: ThreadAction::Stop,
    }
}

fn run_pairing() -> (Vec<u8>, Vec<u8>, DeviceRegistry, Response, Session) {
    let phone = keypair(1);
    let desktop = keypair(2);
    let secret = secret(3);
    let mut registry = DeviceRegistry::new();
    registry.add_pairing(secret, 61_000);
    let (init, first) =
        initiate(&phone, &desktop.public, ALL, Some(&secret), [7; 32]).expect("initiate");
    let response = respond(&desktop, ALL, &mut registry, 1_000, [8; 32], &first);
    let reply = response.reply.clone().expect("a reply");
    let session = init.finish(&reply).expect("phone accepts");
    (first, reply, registry, response, session)
}

#[test]
fn first_pairing_opens_a_session_and_reports_the_new_device() {
    let (first, reply, registry, response, mut phone_session) = run_pairing();
    let accepted = response.outcome.expect("accepted");
    assert!(accepted.paired);
    assert_eq!(accepted.device, keypair(1).public);
    assert!(registry.is_known(&keypair(1).public));
    let mut desktop_session = accepted.session;

    let frame = phone_session.encrypt(&hello("a")).unwrap();
    assert_eq!(desktop_session.decrypt(&frame), Ok(hello("a")));
    let frame = desktop_session.encrypt(&hello("b")).unwrap();
    assert_eq!(phone_session.decrypt(&frame), Ok(hello("b")));

    let (first2, reply2, ..) = run_pairing();
    assert_eq!(first, first2);
    assert_eq!(reply, reply2);
}

#[test]
fn paired_phone_reconnects_without_the_secret() {
    let phone = keypair(1);
    let desktop = keypair(2);
    let mut registry = DeviceRegistry::new();
    pair(&phone, &desktop, &mut registry, &secret(3));

    let (init, first) = initiate(&phone, &desktop.public, ALL, None, [17; 32]).expect("initiate");
    let response = respond(&desktop, ALL, &mut registry, 2_000, [18; 32], &first);
    let accepted = response.outcome.expect("accepted");
    assert!(!accepted.paired);
    assert_eq!(accepted.device, phone.public);
    let mut phone_session = init.finish(&response.reply.unwrap()).unwrap();
    let mut desktop_session = accepted.session;
    let frame = phone_session.encrypt(&hello("x")).unwrap();
    assert_eq!(desktop_session.decrypt(&frame), Ok(hello("x")));
    let frame = desktop_session.encrypt(&hello("y")).unwrap();
    assert_eq!(phone_session.decrypt(&frame), Ok(hello("y")));
}

fn expect_refused(
    phone: &StaticKeypair,
    desktop: &StaticKeypair,
    registry: &mut DeviceRegistry,
    now_ms: u64,
    secret: Option<&PairingSecret>,
    expected: Refusal,
) {
    let (init, first) = initiate(phone, &desktop.public, ALL, secret, [27; 32]).expect("initiate");
    let response = respond(desktop, ALL, registry, now_ms, [28; 32], &first);
    assert_eq!(response.outcome.err(), Some(expected));
    let reply = response.reply.expect("a refused phone still gets a reply");
    assert_eq!(init.finish(&reply).err(), Some(InitiatorError::Refused));
}

#[test]
fn pairing_secret_is_refused_after_one_use_or_expiry() {
    let desktop = keypair(2);
    let (first_phone, second_phone, third_phone) = (keypair(1), keypair(4), keypair(5));
    let mut registry = DeviceRegistry::new();
    pair(&first_phone, &desktop, &mut registry, &secret(3));

    let json = serde_json::to_string(&registry).unwrap();
    let mut registry: DeviceRegistry = serde_json::from_str(&json).unwrap();

    expect_refused(
        &second_phone,
        &desktop,
        &mut registry,
        1_000,
        Some(&secret(3)),
        Refusal::InvalidPairingSecret(second_phone.public),
    );
    registry.add_pairing(secret(6), 5_000);
    expect_refused(
        &third_phone,
        &desktop,
        &mut registry,
        5_000,
        Some(&secret(6)),
        Refusal::InvalidPairingSecret(third_phone.public),
    );
    assert!(!registry.is_known(&second_phone.public));
    assert!(!registry.is_known(&third_phone.public));
}

#[test]
fn unknown_or_revoked_device_is_refused() {
    let desktop = keypair(2);
    let (stranger, paired) = (keypair(4), keypair(1));
    let mut registry = DeviceRegistry::new();
    pair(&paired, &desktop, &mut registry, &secret(3));

    expect_refused(
        &stranger,
        &desktop,
        &mut registry,
        2_000,
        None,
        Refusal::UnknownDevice(stranger.public),
    );

    registry.revoke(&paired.public);
    registry.add_pairing(secret(9), 61_000);
    for secret_arg in [None, Some(secret(9))] {
        expect_refused(
            &paired,
            &desktop,
            &mut registry,
            2_000,
            secret_arg.as_ref(),
            Refusal::RevokedDevice(paired.public),
        );
    }
    let (_, first) =
        initiate(&keypair(8), &desktop.public, ALL, Some(&secret(9)), [1; 32]).expect("initiate");
    let response = respond(&desktop, ALL, &mut registry, 2_000, [2; 32], &first);
    assert!(response.outcome.expect("secret 9 still works").paired);
}

#[test]
fn a_secret_added_twice_is_still_single_use() {
    let desktop = keypair(2);
    let mut registry = DeviceRegistry::new();
    registry.add_pairing(secret(9), 61_000);
    registry.add_pairing(secret(9), 61_000);
    pair(&keypair(7), &desktop, &mut registry, &secret(9));

    let second = keypair(8);
    let (_, first) =
        initiate(&second, &desktop.public, ALL, Some(&secret(9)), [40; 32]).expect("initiate");
    let response = respond(&desktop, ALL, &mut registry, 1_000, [41; 32], &first);
    assert_eq!(
        response.outcome.err(),
        Some(Refusal::InvalidPairingSecret(second.public))
    );
    assert!(!registry.is_known(&second.public));
}

#[test]
fn the_phone_name_reaches_the_desktop_in_the_handshake() {
    let phone = keypair(1);
    let desktop = keypair(2);
    let secret = secret(3);

    let mut registry = DeviceRegistry::new();
    registry.add_pairing(secret, 61_000);
    let (_, first) = initiate_with_name(
        &phone,
        &desktop.public,
        ALL,
        Some(&secret),
        Some("Ana's iPhone"),
        [7; 32],
    )
    .expect("initiate");
    let named = respond(&desktop, ALL, &mut registry, 1_000, [8; 32], &first)
        .outcome
        .expect("accepted");
    assert_eq!(named.name.as_deref(), Some("Ana's iPhone"));

    let other = keypair(4);
    registry.add_pairing(secret, 61_000);
    let (_, first) =
        initiate(&other, &desktop.public, ALL, Some(&secret), [7; 32]).expect("initiate");
    let unnamed = respond(&desktop, ALL, &mut registry, 1_000, [8; 32], &first)
        .outcome
        .expect("accepted");
    assert_eq!(unnamed.name, None);

    let phone = StaticKeypair::from_private([3; 32]);
    let desktop = StaticKeypair::from_private([2; 32]);
    let secret = PairingSecret([5; 16]);
    let versions = VersionRange { min: 1, max: 1 };
    let (_, plain) = initiate(&phone, &desktop.public, versions, Some(&secret), [9; 32]).unwrap();
    let (_, none) = initiate_with_name(
        &phone,
        &desktop.public,
        versions,
        Some(&secret),
        None,
        [9; 32],
    )
    .unwrap();
    assert_eq!(HEXLOWER.encode(&plain), PRE_NAME_FIRST_MESSAGE);
    assert_eq!(HEXLOWER.encode(&none), PRE_NAME_FIRST_MESSAGE);
}
