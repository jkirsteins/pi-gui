//! Tests for pairing and the end of a session.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn counts(shell: &Shell) -> (usize, usize) {
    (shell.log.connects.len(), shell.log.timers.len())
}

fn no_retry_after_foreground(shell: &mut Shell) {
    let before = counts(shell);
    shell.send(Event::Foreground);
    shell.advance(600_000);
    assert_eq!(counts(shell), before, "no retry timer and no new socket");
}

#[test]
fn pairs_from_a_scanned_code_and_reconnects_from_stored_credentials() {
    let mut desktop = FakeDesktop::new();
    let mut shell = Shell::new();
    let mut states = vec![shell.state()];
    shell.send(Event::Start);
    states.push(shell.state());
    let code = desktop.pairing_code(5, 61_000);
    shell.send(Event::Pair { code, name: None });
    states.push(shell.state());
    shell.socket(SocketEvent::Opened);
    shell.presence(true);

    let (conn, url) = shell.log.connects[0].clone();
    assert_eq!(conn, 1);
    assert!(
        url.starts_with("wss://relay.test/v1/rooms/room-1/phone/"),
        "{url}"
    );
    assert_eq!(
        url,
        "wss://relay.test/v1/rooms/room-1/phone/WH2zbxNIaypRgFiPHCdroA"
    );
    assert!(
        shell.log.randoms.iter().all(|(len, _)| *len != 16),
        "no 16-byte random value"
    );
    assert_eq!(shell.log.binaries.len(), 1, "one handshake message");

    assert_eq!(
        shell.handshake(&mut desktop),
        Ok(true),
        "a newly paired device"
    );
    states.push(shell.state());
    assert_eq!(shell.saves(), 1);
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe { thread: None }]
    );
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("t", "p", "T", ThreadStatus::Idle)],
            None,
        ),
    );
    assert!(!shell.view().stale);
    assert_eq!(shell.saves(), 1);
    assert_eq!(
        states,
        vec![
            ConnectionView::Starting,
            ConnectionView::Unpaired,
            ConnectionView::Connecting,
            ConnectionView::Online
        ]
    );

    let stored = shell.store.clone().expect("credentials are stored");
    let mut relaunched = Shell::with_store(Some(stored));
    let mut states = vec![relaunched.state()];
    relaunched.send(Event::Start);
    states.push(relaunched.state());
    relaunched.socket_connect_check(&url);
    assert_eq!(relaunched.connect_and_handshake(&mut desktop), Ok(false));
    states.push(relaunched.state());
    assert_eq!(
        states,
        vec![
            ConnectionView::Starting,
            ConnectionView::Connecting,
            ConnectionView::Online
        ]
    );
    assert_eq!(relaunched.saves(), 0);
}

fn first_url(shell: &Shell) -> String {
    shell.log.connects[0].1.clone()
}

fn pair_refused(desktop: &mut FakeDesktop, code: String) -> Shell {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::Pair { code, name: None });
    shell.connect_and_handshake(desktop).unwrap_err();
    shell
}
#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn ending_answers_stop_retrying() {
    // (a) text that is not a pairing code
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::Pair {
        code: "hello".into(),
        name: None,
    });
    let view = shell.view();
    assert_eq!(view.connection, ConnectionView::Unpaired);
    assert_eq!(view.pairing_error, Some(PairingError::InvalidCode));
    assert!(shell.log.connects.is_empty());

    // (b) the secret expired
    let mut desktop = FakeDesktop::new();
    let code = desktop.pairing_code(5, 1_000);
    let mut shell = pair_refused(&mut desktop, code);
    let view = shell.view();
    assert_eq!(view.connection, ConnectionView::Unpaired);
    assert_eq!(view.pairing_error, Some(PairingError::Refused));
    assert_eq!(shell.saves(), 0);
    assert_eq!(shell.log.closes, vec![1]);
    no_retry_after_foreground(&mut shell);

    // (c) only a newer protocol version
    let mut desktop = FakeDesktop::new();
    desktop.versions = VersionRange { min: 17, max: 17 };
    let code = desktop.pairing_code(5, 61_000);
    let mut shell = pair_refused(&mut desktop, code);
    assert_eq!(
        shell.state(),
        ConnectionView::Incompatible {
            phone: VersionView { min: 1, max: 16 },
            desktop: VersionView { min: 17, max: 17 }
        }
    );
    assert_eq!(shell.saves(), 0);
    assert_eq!(shell.log.closes, vec![1]);
    no_retry_after_foreground(&mut shell);

    // (d) revoked
    let mut desktop = FakeDesktop::new();
    let mut paired = paired_online(&mut desktop);
    let first_id = phone_id(&first_url(&paired)).to_owned();
    desktop.registry.revoke(&desktop.device.unwrap());
    let stored = paired.store.take();
    let mut shell = Shell::with_store(stored);
    shell.defer_writes = true;
    shell.send(Event::Start);
    assert_eq!(
        shell.connect_and_handshake(&mut desktop),
        Err(Refusal::RevokedDevice(desktop.device.unwrap()))
    );
    assert_eq!(shell.state(), ConnectionView::Revoked);
    assert_eq!(shell.writes.len(), 1);
    assert_eq!(shell.writes[0].operation, StoreOperation::Delete);
    assert_eq!(shell.log.closes, vec![1]);
    no_retry_after_foreground(&mut shell);
    let randoms = shell.log.randoms.len();
    let code = desktop.pairing_code(6, 61_000);
    shell.send(Event::Pair { code, name: None });
    assert_eq!(
        shell.log.randoms[randoms..]
            .iter()
            .map(|r| r.0)
            .collect::<Vec<_>>(),
        vec![32]
    );
    let new_id = phone_id(&shell.log.connects[1].1).to_owned();
    assert_eq!(new_id, "Jf3CPoTYBrOgApw5lrXhXQ");
    assert_ne!(new_id, first_id);
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(true));
    assert_eq!(shell.state(), ConnectionView::Online);
    assert_eq!(shell.writes.len(), 1, "the Save waits for the Delete");
    shell.finish_write(0);
    assert!(shell.log.stores.contains(&StoreOperation::Delete));
    assert_eq!(shell.writes.len(), 1);
    assert!(matches!(
        shell.writes[0].operation,
        StoreOperation::Save { .. }
    ));
    shell.finish_write(0);
    assert!(shell.store.is_some());
    let mut relaunched = Shell::with_store(shell.store.clone());
    relaunched.send(Event::Start);
    assert_eq!(relaunched.state(), ConnectionView::Connecting);

    // (e) replaced
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let url = first_url(&shell);
    shell.send(Event::OpenThread { thread: "t".into() });
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("t".into())
        }]
    );
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("t", "p", "T", ThreadStatus::Idle)],
            Some(page(
                "t",
                0,
                vec![entry(0, EntryKind::User, "hello", false)],
            )),
        ),
    );
    shell.closed(4409);
    let view = shell.view();
    assert_eq!(
        view.connection,
        ConnectionView::InUseElsewhere { retrying: false }
    );
    assert!(view.stale);
    assert_eq!(view.projects[0].threads.len(), 1);
    let thread_view = view.thread.expect("the thread stays visible");
    assert_eq!(thread_view.items.len(), 1);
    let composer = thread_view.composer;
    assert!(composer.can_send);
    assert!(!(composer.can_steer || composer.can_queue || composer.can_stop));

    let before = counts(&shell);
    shell.advance(600_000);
    shell.send(Event::NetworkChanged);
    assert_eq!(counts(&shell), before);
    shell.send(Event::Foreground);
    assert_eq!(shell.log.connects.len(), before.0 + 1);
    assert_eq!(shell.log.connects.last().unwrap().1, url);
    shell.socket(SocketEvent::Opened);
    shell.closed(4409);
    assert_eq!(
        shell.state(),
        ConnectionView::InUseElsewhere { retrying: false }
    );
    let before = counts(&shell);
    shell.advance(600_000);
    assert_eq!(counts(&shell), before);
    let saves = shell.saves();
    shell.send(Event::Foreground);
    assert_eq!(shell.log.connects.len(), before.0 + 1);
    let mut desktop = desktop.restarted();
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    assert_eq!(shell.state(), ConnectionView::Online);
    assert_eq!(shell.saves(), saves);

    shell.closed(4409);
    shell.send(Event::Foreground);
    shell.socket(SocketEvent::Opened);
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 0 });
    let conn = shell.log.connects.last().unwrap().0;
    let renders = shell.log.renders;
    shell.advance(15_000);
    assert_eq!(*shell.log.closes.last().unwrap(), conn);
    assert_eq!(
        shell.state(),
        ConnectionView::InUseElsewhere { retrying: false }
    );
    assert!(shell.log.renders > renders, "the drop renders");
}

#[test]
fn the_device_name_reaches_the_desktop_at_pairing() {
    let mut desktop = FakeDesktop::new();
    let mut first = Shell::new();
    first.send(Event::Start);
    let code = desktop.pairing_code(5, 61_000);
    first.send(Event::Pair {
        code,
        name: Some("Ana's iPhone".into()),
    });
    assert_eq!(first.connect_and_handshake(&mut desktop), Ok(true));
    assert_eq!(desktop.name.as_deref(), Some("Ana's iPhone"));

    let mut second = Shell::new();
    second.send(Event::Start);
    let code = desktop.pairing_code(6, 61_000);
    second.send(Event::Pair { code, name: None });
    assert_eq!(second.connect_and_handshake(&mut desktop), Ok(true));
    assert_eq!(desktop.name, None);

    let mut third = Shell::with_store(first.store.clone());
    third.send(Event::Start);
    assert_eq!(third.connect_and_handshake(&mut desktop), Ok(false));
    assert_eq!(desktop.name, None);
}

#[test]
fn empty_random_results_fail_closed() {
    // pairing: the shell could not make random bytes
    let mut desktop = FakeDesktop::new();
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.empty_random = true;
    let code = desktop.pairing_code(5, 61_000);
    shell.send(Event::Pair { code, name: None });
    assert_eq!(shell.state(), ConnectionView::Unpaired);
    assert!(shell.log.connects.is_empty(), "no socket was requested");

    // reconnecting: no handshake frame without a seed
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.empty_random = true;
    let frames = shell.log.binaries.len();
    let closes = shell.log.closes.len();
    shell.presence(false);
    shell.presence(true);
    assert_eq!(shell.log.binaries.len(), frames, "no frame was sent");
    assert_eq!(shell.log.closes.len(), closes + 1, "the socket was closed");
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 1 });
}

const NONCE: &str = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC";
const PHONE_ID: &str = "WH2zbxNIaypRgFiPHCdroA";

fn hash(room: &str, phone: &str, nonce: &str) -> Vec<u8> {
    use sha2::{Digest, Sha256};
    Sha256::digest(format!("pi-relay-phone-v1\n{room}\n{phone}\n{nonce}")).to_vec()
}

fn hex(bytes: &[u8]) -> String {
    data_encoding::HEXLOWER.encode(bytes)
}

fn b64(bytes: &[u8]) -> String {
    data_encoding::BASE64URL_NOPAD.encode(bytes)
}

#[test]
fn pairing_attests_a_new_key_and_later_connections_assert() {
    let mut desktop = FakeDesktop::new();
    let mut shell = Shell::new();
    shell.send(Event::Start);
    let code = desktop.pairing_code(5, 61_000);
    shell.send(Event::Pair { code, name: None });
    shell.socket(SocketEvent::Opened);
    shell.challenge(NONCE);

    let expected = hash(ROOM, PHONE_ID, NONCE);
    assert_eq!(
        hex(&expected),
        "33f2f757a70e3f6ecc474fa352f353caa76a44b7ca80881489822c240660a314"
    );
    assert_eq!(
        shell.log.attests,
        vec![AttestOperation::Attest {
            client_data_hash: expected
        }]
    );
    assert!(shell.log.binaries.is_empty(), "no frame before the proof");

    let key = vec![7u8; 32];
    let attestation = vec![1u8, 2, 3, 4, 5];
    shell.attested(AttestOutput::Attested {
        key: key.clone(),
        attestation: attestation.clone(),
    });
    assert_eq!(
        shell.log.texts.last().unwrap(),
        &format!(
            r#"{{"type":"attest","key":"{}","attestation":"{}"}}"#,
            b64(&key),
            b64(&attestation)
        )
    );
    assert!(shell.log.binaries.is_empty());

    shell.presence(true);
    assert_eq!(shell.handshake(&mut desktop), Ok(true));
    assert_eq!(shell.state(), ConnectionView::Online);
    let stored = shell.store.clone().expect("credentials are stored");
    let saved: serde_json::Value = serde_json::from_slice(&stored).unwrap();
    assert_eq!(saved["relay_key"]["Apple"], b64(&key));

    let mut relaunched = Shell::with_store(Some(stored));
    relaunched.send(Event::Start);
    relaunched.socket(SocketEvent::Opened);
    let other = "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD";
    relaunched.challenge(other);
    assert_eq!(
        relaunched.log.attests,
        vec![AttestOperation::Assert {
            key: key.clone(),
            client_data_hash: hash(ROOM, PHONE_ID, other)
        }]
    );
    relaunched.attested(AttestOutput::Asserted {
        assertion: vec![9, 9],
    });
    assert_eq!(
        relaunched.log.texts.last().unwrap(),
        &format!(
            r#"{{"type":"assert","key":"{}","assertion":"{}"}}"#,
            b64(&key),
            b64(&[9, 9])
        )
    );

    let mut older = FakeDesktop::new();
    let mut plain = Shell::new();
    plain.send(Event::Start);
    let code = older.pairing_code(5, 61_000);
    plain.send(Event::Pair { code, name: None });
    plain.socket(SocketEvent::Opened);
    plain.presence(true);
    assert!(
        plain.log.attests.is_empty(),
        "no App Attest without a challenge"
    );
    assert_eq!(plain.log.binaries.len(), 1, "the handshake starts");
}

#[test]
fn without_app_attest_the_core_sends_the_development_proof() {
    let mut desktop = FakeDesktop::new();
    let mut shell = Shell::new();
    shell.send(Event::Start);
    let code = desktop.pairing_code(5, 61_000);
    shell.send(Event::Pair { code, name: None });
    shell.socket(SocketEvent::Opened);
    shell.challenge(NONCE);
    shell.attested(AttestOutput::Unsupported);
    assert_eq!(
        shell.log.texts.last().unwrap(),
        &format!(r#"{{"type":"attest","key":"{PHONE_ID}","dev":true}}"#)
    );
    shell.presence(true);
    assert_eq!(shell.handshake(&mut desktop), Ok(true));
    let stored = shell.store.clone().expect("credentials are stored");

    let mut relaunched = Shell::with_store(Some(stored));
    relaunched.send(Event::Start);
    relaunched.socket(SocketEvent::Opened);
    relaunched.challenge(NONCE);
    assert_eq!(
        relaunched.log.texts.last().unwrap(),
        &format!(r#"{{"type":"assert","key":"{PHONE_ID}","dev":true}}"#)
    );
    assert!(relaunched.log.attests.is_empty());
}
