//! Tests for the desktop bridge state machine.

use data_encoding::BASE64URL_NOPAD;
use ed25519_dalek::{Signature, SigningKey};
use pi_remote_node::{
    Bridge, BridgeConfig, BridgeInput, BridgeOutput, Env, PhoneRecord, PushQuickAnswer,
    RelayStatus, SavedPhones,
};
use pi_remote_protocol::{
    DeviceRegistry, Initiator, Message, Notice, NoticeQuickAnswer, PairingPayload, PairingSecret,
    SUPPORTED_VERSIONS, Session, StateSnapshot, StaticKeypair, initiate, initiate_with_name,
    open_notice, respond,
};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;

/// The version the test phones and the bridge agree on.
const PHONE_VERSION: u16 = SUPPORTED_VERSIONS.max;
const NOISE_KEY: [u8; 32] = [1; 32];
const RELAY_SEED: [u8; 32] = [2; 32];

struct TestEnv {
    now: u64,
    random: VecDeque<u8>,
}

impl Env for TestEnv {
    fn now_ms(&mut self) -> u64 {
        self.now
    }
    fn random(&mut self, out: &mut [u8]) {
        for byte in out.iter_mut() {
            *byte = self.random.pop_front().unwrap_or(0);
        }
    }
}

struct Rig {
    bridge: Bridge,
    env: TestEnv,
}

fn config(relay_url: &str, saved: Option<String>) -> BridgeConfig {
    BridgeConfig {
        relay_url: relay_url.into(),
        noise_key: BASE64URL_NOPAD.encode(&NOISE_KEY),
        relay_key: BASE64URL_NOPAD.encode(&RELAY_SEED),
        saved,
        pairing_ttl_ms: None,
    }
}

fn room_id() -> String {
    let key = SigningKey::from_bytes(&RELAY_SEED).verifying_key();
    BASE64URL_NOPAD.encode(&Sha256::digest(key.to_bytes()))
}

impl Rig {
    fn new(relay_url: &str, saved: Option<String>) -> Rig {
        Rig::with_config(&config(relay_url, saved))
    }

    fn with_config(config: &BridgeConfig) -> Rig {
        Rig {
            bridge: Bridge::new(config).expect("the config is valid"),
            env: TestEnv {
                now: 1_000,
                random: VecDeque::new(),
            },
        }
    }

    fn feed(&mut self, input: BridgeInput) -> Vec<BridgeOutput> {
        self.bridge.handle(input, &mut self.env)
    }

    fn queue_random(&mut self, bytes: &[u8]) {
        self.env.random.extend(bytes.iter().copied());
    }

    fn text(&mut self, conn: u32, text: &str) -> Vec<BridgeOutput> {
        self.feed(BridgeInput::Text {
            conn,
            text: text.into(),
        })
    }

    fn binary(&mut self, conn: u32, bytes: &[u8]) -> Vec<BridgeOutput> {
        self.feed(BridgeInput::Binary {
            conn,
            bytes: BASE64URL_NOPAD.encode(bytes),
        })
    }

    fn timer(&mut self, id: u32) -> Vec<BridgeOutput> {
        self.feed(BridgeInput::Timer { id })
    }

    fn closed(&mut self, conn: u32) -> Vec<BridgeOutput> {
        self.feed(BridgeInput::Closed { conn, code: 1006 })
    }

    /// Start, open, challenge and ready on connection 1.
    fn sign_in(&mut self) {
        self.feed(BridgeInput::Start);
        self.feed(BridgeInput::Opened { conn: 1 });
        self.text(1, r#"{"type":"challenge","nonce":"n1"}"#);
        let out = self.text(1, r#"{"type":"ready","phone":false,"version":2}"#);
        assert_eq!(
            out,
            vec![BridgeOutput::Status {
                status: RelayStatus::Connected
            }]
        );
    }
}

fn timer_of(outputs: &[BridgeOutput]) -> (u32, u32) {
    let timers: Vec<_> = outputs
        .iter()
        .filter_map(|o| match o {
            BridgeOutput::Timer { id, ms } => Some((*id, *ms)),
            _ => None,
        })
        .collect();
    assert_eq!(timers.len(), 1, "expected one timer in {outputs:?}");
    timers[0]
}

fn connect_of(outputs: &[BridgeOutput]) -> (u32, String) {
    let connects: Vec<_> = outputs
        .iter()
        .filter_map(|o| match o {
            BridgeOutput::Connect { conn, url } => Some((*conn, url.clone())),
            _ => None,
        })
        .collect();
    assert_eq!(connects.len(), 1, "expected one connect in {outputs:?}");
    connects[0].clone()
}

fn message_json(message: &Message) -> String {
    serde_json::to_string(message).unwrap()
}

#[test]
fn the_bridge_signs_in_and_sends_heartbeats() {
    let mut rig = Rig::new("wss://relay.test/", None);
    let room = room_id();

    let out = rig.feed(BridgeInput::Start);
    let (conn, url) = connect_of(&out);
    assert_eq!(url, format!("wss://relay.test/v1/rooms/{room}/desktop"));
    assert!(out.contains(&BridgeOutput::Status {
        status: RelayStatus::Connecting
    }));
    let (mut tick, ms) = timer_of(&out);
    assert_eq!(ms, 5000);
    assert_eq!(rig.feed(BridgeInput::Start), vec![]);

    let out = rig.feed(BridgeInput::Opened { conn });
    assert_eq!(
        out,
        vec![BridgeOutput::SendText {
            conn,
            text: "ping".into()
        }]
    );

    let out = rig.text(conn, r#"{"type":"challenge","nonce":"nonce-1"}"#);
    let [
        BridgeOutput::SendText {
            conn: sent_on,
            text,
        },
    ] = out.as_slice()
    else {
        panic!("expected one auth message, got {out:?}");
    };
    assert_eq!(*sent_on, conn);
    let auth: serde_json::Value = serde_json::from_str(text).unwrap();
    assert_eq!(auth["type"], "auth");
    let verifying = SigningKey::from_bytes(&RELAY_SEED).verifying_key();
    assert_eq!(auth["key"], BASE64URL_NOPAD.encode(&verifying.to_bytes()));
    let signature_bytes = BASE64URL_NOPAD
        .decode(auth["signature"].as_str().unwrap().as_bytes())
        .unwrap();
    let signature = Signature::from_slice(&signature_bytes).unwrap();
    verifying
        .verify_strict(
            format!("pi-relay-auth-v1\n{room}\nnonce-1").as_bytes(),
            &signature,
        )
        .expect("the signature verifies");

    let out = rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
    assert_eq!(
        out,
        vec![BridgeOutput::Status {
            status: RelayStatus::Connected
        }]
    );

    for _ in 0..2 {
        let out = rig.timer(tick);
        assert!(out.contains(&BridgeOutput::SendText {
            conn,
            text: "ping".into()
        }));
        let (next, ms) = timer_of(&out);
        assert_eq!(ms, 5000);
        assert_ne!(next, tick);
        tick = next;
        assert_eq!(rig.text(conn, "pong"), vec![]);
    }
}

fn delays(rig: &mut Rig, halves: &[u32], pick_largest: bool) -> (Vec<u32>, u32) {
    let mut result = Vec::new();
    rig.feed(BridgeInput::Start);
    let mut conn = 1;
    for half in halves {
        let r: u32 = if pick_largest { *half } else { 0 };
        rig.queue_random(&r.to_le_bytes());
        let out = rig.closed(conn);
        let (retry, ms) = timer_of(&out);
        result.push(ms);
        let out = rig.timer(retry);
        let (next_conn, _) = connect_of(&out);
        conn = next_conn;
    }
    (result, conn)
}

#[test]
#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
fn the_bridge_reconnects_with_backoff_after_silence_and_on_wake() {
    let halves = [500, 1000, 2000, 4000, 8000, 15000, 15000];
    let mut rig = Rig::new("wss://relay.test", None);
    assert_eq!(
        delays(&mut rig, &halves, false).0,
        vec![500, 1000, 2000, 4000, 8000, 15000, 15000]
    );
    let mut rig = Rig::new("wss://relay.test", None);
    let (largest, conn) = delays(&mut rig, &halves, true);
    assert_eq!(largest, vec![1000, 2000, 4000, 8000, 16000, 30000, 30000]);

    // After seven failures, a connection that reaches ready starts the backoff again at attempt 1.
    rig.feed(BridgeInput::Opened { conn });
    rig.text(conn, r#"{"type":"challenge","nonce":"n0"}"#);
    rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
    rig.queue_random(&500u32.to_le_bytes());
    let out = rig.closed(conn);
    assert!(out.contains(&BridgeOutput::Status {
        status: RelayStatus::Reconnecting
    }));
    assert_eq!(timer_of(&out).1, 1000);

    // A connection that reached ready reports Reconnecting and restarts the backoff.
    let mut rig = Rig::new("wss://relay.test", None);
    rig.sign_in();
    rig.queue_random(&250u32.to_le_bytes());
    let out = rig.closed(1);
    assert!(out.contains(&BridgeOutput::Status {
        status: RelayStatus::Reconnecting
    }));
    let (retry, ms) = timer_of(&out);
    assert!((500..=1000).contains(&ms), "delay {ms}");

    // The old heartbeat timer of the dead connection changes nothing.
    assert_eq!(rig.timer(1), vec![]);

    // Silence after the socket opened.
    let out = rig.timer(retry);
    let (conn, _) = connect_of(&out);
    assert_eq!(conn, 2);
    let (mut tick, _) = timer_of(&out);
    rig.feed(BridgeInput::Opened { conn });
    // A relay that answers every ping with pong is never dropped, however many ticks pass.
    for _ in 0..4 {
        let out = rig.timer(tick);
        assert!(out.contains(&BridgeOutput::SendText {
            conn,
            text: "ping".into()
        }));
        assert!(!out.contains(&BridgeOutput::Close { conn }));
        tick = timer_of(&out).0;
        assert_eq!(rig.text(conn, "pong"), vec![]);
    }
    for _ in 0..2 {
        let out = rig.timer(tick);
        assert!(out.contains(&BridgeOutput::SendText {
            conn,
            text: "ping".into()
        }));
        tick = timer_of(&out).0;
    }
    rig.queue_random(&0u32.to_le_bytes());
    let out = rig.timer(tick);
    assert!(out.contains(&BridgeOutput::Close { conn }));
    let (retry, ms) = timer_of(&out);
    assert_eq!(ms, 1000);
    assert_eq!(rig.closed(conn), vec![], "the dropped socket is ignored");
    assert_eq!(rig.text(conn, "pong"), vec![]);
    assert_eq!(rig.timer(tick), vec![], "the old tick is stale");

    // Silence while connecting: no ping goes out, the socket is dropped after three ticks.
    let out = rig.timer(retry);
    let (conn, _) = connect_of(&out);
    assert_eq!(conn, 3);
    let (mut tick, _) = timer_of(&out);
    for _ in 0..2 {
        let out = rig.timer(tick);
        assert!(
            !out.iter()
                .any(|o| matches!(o, BridgeOutput::SendText { .. }))
        );
        tick = timer_of(&out).0;
    }
    rig.queue_random(&0u32.to_le_bytes());
    let out = rig.timer(tick);
    assert!(out.contains(&BridgeOutput::Close { conn }));
    let (retry, _) = timer_of(&out);

    // Wake while waiting to retry: connect at once, the pending retry timer is stale.
    let out = rig.feed(BridgeInput::Resume);
    let (conn, _) = connect_of(&out);
    assert_eq!(conn, 4);
    assert!(!out.iter().any(|o| matches!(o, BridgeOutput::Close { .. })));
    assert_eq!(rig.timer(retry), vec![], "the retry timer was cancelled");
    rig.feed(BridgeInput::Opened { conn });
    rig.text(conn, r#"{"type":"challenge","nonce":"n2"}"#);
    let out = rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
    assert_eq!(
        out,
        vec![BridgeOutput::Status {
            status: RelayStatus::Connected
        }]
    );

    // Wake while connected: close the socket first, then connect again.
    let out = rig.feed(BridgeInput::Resume);
    assert_eq!(out[0], BridgeOutput::Close { conn });
    let (new_conn, _) = connect_of(&out);
    assert_eq!(new_conn, 5);
    assert!(out.contains(&BridgeOutput::Status {
        status: RelayStatus::Reconnecting
    }));
    assert_eq!(rig.closed(conn), vec![]);
    assert_eq!(
        rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#),
        vec![]
    );
    assert_eq!(rig.binary(conn, b"stale"), vec![]);
    assert_eq!(rig.feed(BridgeInput::Opened { conn }), vec![]);
}

fn registry_knowing(phone: &StaticKeypair) -> String {
    let mut registry = DeviceRegistry::new();
    let secret = PairingSecret([5; 16]);
    registry.add_pairing(secret, u64::MAX);
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let (_, first) = initiate(phone, &desktop, SUPPORTED_VERSIONS, Some(&secret), [3; 32]).unwrap();
    let response = respond(
        &StaticKeypair::from_private(NOISE_KEY),
        SUPPORTED_VERSIONS,
        &mut registry,
        0,
        [4; 32],
        &first,
    );
    assert!(response.outcome.is_ok());
    serde_json::to_string(&SavedPhones {
        registry,
        ..Default::default()
    })
    .unwrap()
}

fn reply_of(outputs: &[BridgeOutput]) -> Vec<u8> {
    let replies: Vec<_> = outputs
        .iter()
        .filter_map(|o| match o {
            BridgeOutput::SendBinary { bytes, .. } => {
                Some(BASE64URL_NOPAD.decode(bytes.as_bytes()).unwrap())
            }
            _ => None,
        })
        .collect();
    assert_eq!(replies.len(), 1, "expected one binary frame in {outputs:?}");
    replies[0].clone()
}

fn open_phone_session(
    rig: &mut Rig,
    phone: &StaticKeypair,
    secret: Option<&PairingSecret>,
    seed: u8,
) -> (Session, Vec<u8>, Vec<BridgeOutput>) {
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let (initiator, first): (Initiator, Vec<u8>) =
        initiate(phone, &desktop, SUPPORTED_VERSIONS, secret, [seed; 32]).unwrap();
    let out = rig.binary(1, &first);
    let session = initiator
        .finish(&reply_of(&out))
        .expect("the reply is accepted");
    (session, first, out)
}

#[test]
fn a_replayed_handshake_does_not_count_as_a_connected_phone() {
    let phone = StaticKeypair::from_private([9; 32]);
    let mut rig = Rig::new("wss://relay.test", Some(registry_knowing(&phone)));
    rig.sign_in();

    let (mut session, first, out) = open_phone_session(&mut rig, &phone, None, 11);
    assert_eq!(out.len(), 1, "only the reply: {out:?}");

    let subscribe = Message::Subscribe { thread: None };
    let frame = session.encrypt(&subscribe).unwrap();
    let out = rig.binary(1, &frame);
    assert_eq!(
        out,
        vec![
            BridgeOutput::Phone {
                connected: true,
                version: Some(PHONE_VERSION)
            },
            BridgeOutput::Received {
                message: message_json(&subscribe)
            },
        ]
    );

    let snapshot = Message::StateSnapshot(StateSnapshot {
        seq: 1,
        projects: vec![],
        threads: vec![],
        transcript: None,
        cards: Vec::new(),
        mcp_waits: Vec::new(),
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits: Vec::new(),
        intent: None,
        workflow: None,
    });
    let out = rig.feed(BridgeInput::Send {
        message: message_json(&snapshot),
    });
    assert_eq!(session.decrypt(&reply_of(&out)).unwrap(), snapshot);

    // The relay says a phone joined: the old session ends. A copy of the first message gets a
    // reply but proves nothing; a frame that does not decrypt changes nothing visible.
    let out = rig.text(1, r#"{"type":"phone-joined"}"#);
    assert_eq!(
        out,
        vec![BridgeOutput::Phone {
            connected: false,
            version: None
        }]
    );
    let out = rig.binary(1, &first);
    assert_eq!(out.len(), 1);
    assert!(matches!(out[0], BridgeOutput::SendBinary { .. }));
    assert_eq!(rig.binary(1, b"not a frame at all"), vec![]);
    let out = rig.feed(BridgeInput::Send {
        message: message_json(&snapshot),
    });
    assert_eq!(out, vec![], "no phone is connected");

    // The real phone comes back, then leaves.
    rig.text(1, r#"{"type":"phone-joined"}"#);
    let (mut session, _, _) = open_phone_session(&mut rig, &phone, None, 12);
    let out = rig.binary(1, &session.encrypt(&subscribe).unwrap());
    assert_eq!(
        out[0],
        BridgeOutput::Phone {
            connected: true,
            version: Some(PHONE_VERSION)
        }
    );
    let out = rig.text(1, r#"{"type":"phone-left"}"#);
    assert_eq!(
        out,
        vec![BridgeOutput::Phone {
            connected: false,
            version: None
        }]
    );
    let out = rig.feed(BridgeInput::Send {
        message: message_json(&snapshot),
    });
    assert_eq!(out, vec![]);
}

fn registry_knowing_all(phones: &[&StaticKeypair]) -> DeviceRegistry {
    let mut registry = DeviceRegistry::new();
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    for (i, phone) in phones.iter().enumerate() {
        let secret = PairingSecret([5 + u8::try_from(i).unwrap(); 16]);
        registry.add_pairing(secret, u64::MAX);
        let (_, first) =
            initiate(phone, &desktop, SUPPORTED_VERSIONS, Some(&secret), [3; 32]).unwrap();
        let response = respond(
            &StaticKeypair::from_private(NOISE_KEY),
            SUPPORTED_VERSIONS,
            &mut registry,
            0,
            [4; 32],
            &first,
        );
        assert!(response.outcome.is_ok());
    }
    registry
}

fn saved_of(outputs: &[BridgeOutput]) -> Option<String> {
    outputs.iter().rev().find_map(|o| match o {
        BridgeOutput::Saved { saved } => Some(saved.clone()),
        _ => None,
    })
}

fn pairing_with_ttl(outputs: &[BridgeOutput]) -> (PairingPayload, u32) {
    let payloads: Vec<_> = outputs
        .iter()
        .filter_map(|o| match o {
            BridgeOutput::Pairing {
                payload,
                expires_in_ms,
                ..
            } => Some((payload.clone(), *expires_in_ms)),
            _ => None,
        })
        .collect();
    assert_eq!(payloads.len(), 1, "expected one pairing in {outputs:?}");
    (
        PairingPayload::decode(&payloads[0].0).expect("the payload decodes"),
        payloads[0].1,
    )
}

fn pairing_of(outputs: &[BridgeOutput]) -> PairingPayload {
    pairing_with_ttl(outputs).0
}

#[test]
fn a_phone_pairs_and_later_reconnects_from_the_reported_registry() {
    let phone = StaticKeypair::from_private([9; 32]);
    let mut rig = Rig::new("wss://relay.test", None);
    rig.sign_in();

    rig.queue_random(&[7; 16]);
    let out = rig.feed(BridgeInput::CreatePairing);
    let (payload, ttl) = pairing_with_ttl(&out);
    assert_eq!(ttl, 300_000);
    assert_eq!(payload.relay_url, "wss://relay.test");
    assert_eq!(payload.room_id, room_id());
    assert_eq!(
        payload.desktop_key,
        StaticKeypair::from_private(NOISE_KEY).public
    );
    assert_eq!(payload.secret, PairingSecret([7; 16]));
    let after_secret = saved_of(&out).expect("the registry is reported after a pairing secret");

    let (mut session, _, out) = open_phone_session(&mut rig, &phone, Some(&payload.secret), 21);
    let after_pairing = saved_of(&out).expect("the registry is reported after pairing");
    assert_ne!(after_pairing, after_secret);
    let subscribe = Message::Subscribe { thread: None };
    let out = rig.binary(1, &session.encrypt(&subscribe).unwrap());
    assert_eq!(out, vec![], "the new phone awaits confirmation");
    let out = rig.feed(BridgeInput::Confirm {
        device: BASE64URL_NOPAD.encode(&phone.public.0),
    });
    assert_eq!(
        out[0],
        BridgeOutput::Phone {
            connected: true,
            version: Some(PHONE_VERSION)
        }
    );

    // A second secret used 5 minutes and 1 ms after it was made is refused.
    rig.text(1, r#"{"type":"phone-joined"}"#);
    rig.queue_random(&[8; 16]);
    let late = pairing_of(&rig.feed(BridgeInput::CreatePairing));
    rig.env.now += 300_001;
    let other = StaticKeypair::from_private([10; 32]);
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let (initiator, first) = initiate(
        &other,
        &desktop,
        SUPPORTED_VERSIONS,
        Some(&late.secret),
        [22; 32],
    )
    .unwrap();
    let out = rig.binary(1, &first);
    assert!(initiator.finish(&reply_of(&out)).is_err());
    let last = saved_of(&out).expect("the expired secret changes the registry");

    // A new bridge from the last reported registry accepts the paired phone without a secret.
    let mut fresh = Rig::new("wss://relay.test", Some(last));
    fresh.sign_in();
    let (mut session, _, _) = open_phone_session(&mut fresh, &phone, None, 23);
    let out = fresh.binary(1, &session.encrypt(&subscribe).unwrap());
    assert_eq!(
        out[0],
        BridgeOutput::Phone {
            connected: true,
            version: Some(PHONE_VERSION)
        }
    );

    // A bridge with a 2000 ms lifetime refuses its secret 2001 ms later.
    let mut short = Rig::with_config(&BridgeConfig {
        pairing_ttl_ms: Some(2000),
        ..config("wss://relay.test", None)
    });
    short.sign_in();
    short.queue_random(&[9; 16]);
    let (payload, ttl) = pairing_with_ttl(&short.feed(BridgeInput::CreatePairing));
    assert_eq!(ttl, 2000);
    short.env.now += 2001;
    let (initiator, first) = initiate(
        &other,
        &desktop,
        SUPPORTED_VERSIONS,
        Some(&payload.secret),
        [24; 32],
    )
    .unwrap();
    let out = short.binary(1, &first);
    assert!(initiator.finish(&reply_of(&out)).is_err());
}

fn key_text(phone: &StaticKeypair) -> String {
    BASE64URL_NOPAD.encode(&phone.public.0)
}

fn saved_phones(outputs: &[BridgeOutput]) -> SavedPhones {
    serde_json::from_str(&saved_of(outputs).expect("saved phones were reported")).unwrap()
}

fn record(phone: &StaticKeypair, name: Option<&str>, at: u64) -> PhoneRecord {
    PhoneRecord {
        key: key_text(phone),
        name: name.map(str::to_string),
        paired_at_ms: at,
        last_seen_ms: at,
        relay_id: None,
        push_token: None,
    }
}

fn saved_with_paired(phone: &StaticKeypair) -> String {
    let mut saved: SavedPhones = serde_json::from_str(&registry_knowing(phone)).unwrap();
    saved.phone = Some(record(phone, Some("A"), 500));
    serde_json::to_string(&saved).unwrap()
}

/// A phone pairs with a fresh secret and opens a session. Returns the session and the outputs.
fn pair_phone(
    rig: &mut Rig,
    conn: u32,
    phone: &StaticKeypair,
    name: Option<&str>,
    secret_byte: u8,
    seed: u8,
) -> (Session, Vec<BridgeOutput>) {
    rig.queue_random(&[secret_byte; 16]);
    let payload = pairing_of(&rig.feed(BridgeInput::CreatePairing));
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let (initiator, first) = initiate_with_name(
        phone,
        &desktop,
        SUPPORTED_VERSIONS,
        Some(&payload.secret),
        name,
        [seed; 32],
    )
    .unwrap();
    let out = rig.binary(conn, &first);
    let session = initiator
        .finish(&reply_of(&out))
        .expect("the phone is accepted");
    (session, out)
}

fn refused(rig: &mut Rig, conn: u32, phone: &StaticKeypair, seed: u8) -> Vec<BridgeOutput> {
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let (initiator, first) =
        initiate(phone, &desktop, SUPPORTED_VERSIONS, None, [seed; 32]).unwrap();
    let out = rig.binary(conn, &first);
    assert!(
        initiator.finish(&reply_of(&out)).is_err(),
        "{phone:?} was not refused"
    );
    out
}

#[test]
#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
fn a_new_phone_is_held_until_it_is_confirmed() {
    let a = StaticKeypair::from_private([9; 32]);
    let b = StaticKeypair::from_private([10; 32]);
    let c = StaticKeypair::from_private([11; 32]);
    let mut rig = Rig::new("wss://relay.test", Some(saved_with_paired(&a)));
    rig.sign_in();

    let raw = format!("Ana's\u{7} iPhone\n{}", "x".repeat(100));
    let (mut session, out) = pair_phone(&mut rig, 1, &b, Some(&raw), 6, 31);
    let saved = saved_phones(&out);
    assert_eq!(saved.phone, Some(record(&a, Some("A"), 500)));
    let expected_name = format!("Ana's iPhone{}", "x".repeat(64 - "Ana's iPhone".len()));
    let mut expected = record(&b, Some(&expected_name), 1_000);
    expected.relay_id = Some(PairingSecret([6; 16]).phone_id());
    assert_eq!(saved.awaiting, Some(expected));

    let snapshot = Message::StateSnapshot(StateSnapshot {
        seq: 1,
        projects: vec![],
        threads: vec![],
        transcript: None,
        cards: Vec::new(),
        mcp_waits: Vec::new(),
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits: Vec::new(),
        intent: None,
        workflow: None,
    });
    for message in [
        Message::Subscribe {
            thread: Some("T".into()),
        },
        Message::PageRequest {
            thread: "T".into(),
            before: 5,
        },
        Message::Subscribe { thread: None },
    ] {
        assert_eq!(rig.binary(1, &session.encrypt(&message).unwrap()), vec![]);
    }
    let send = BridgeInput::Send {
        message: message_json(&snapshot),
    };
    assert_eq!(
        rig.feed(send.clone()),
        vec![],
        "an awaiting phone gets no frame"
    );
    let last = saved.clone();

    // A new bridge from the saved phones holds B in the same way.
    let mut fresh = Rig::new(
        "wss://relay.test",
        Some(serde_json::to_string(&last).unwrap()),
    );
    fresh.sign_in();
    let (mut session, _, out) = open_phone_session(&mut fresh, &b, None, 32);
    assert_eq!(out.len(), 1);
    let subscribe = Message::Subscribe { thread: None };
    for message in [
        Message::Subscribe {
            thread: Some("T".into()),
        },
        Message::PageRequest {
            thread: "T".into(),
            before: 5,
        },
        subscribe.clone(),
    ] {
        assert_eq!(fresh.binary(1, &session.encrypt(&message).unwrap()), vec![]);
    }
    assert_eq!(fresh.feed(send), vec![]);

    fresh.env.now = 2_000;
    let unknown = fresh.feed(BridgeInput::Confirm {
        device: BASE64URL_NOPAD.encode(&[1u8; 32]),
    });
    assert_eq!(unknown, vec![]);
    let out = fresh.feed(BridgeInput::Confirm {
        device: key_text(&b),
    });
    assert_eq!(
        out[0],
        BridgeOutput::Phone {
            connected: true,
            version: Some(PHONE_VERSION)
        }
    );
    assert_eq!(
        out[1],
        BridgeOutput::Received {
            message: message_json(&subscribe)
        }
    );
    assert_eq!(
        out.iter()
            .filter(|o| matches!(o, BridgeOutput::Received { .. }))
            .count(),
        1
    );
    let saved = saved_phones(&out);
    assert_eq!(
        saved.phone,
        Some(PhoneRecord {
            last_seen_ms: 2_000,
            relay_id: Some(PairingSecret([6; 16]).phone_id()),
            ..record(&b, Some(&expected_name), 1_000)
        })
    );
    assert_eq!(saved.awaiting, None);
    assert!(saved.registry.is_revoked(&a.public));
    let out = fresh.feed(send_of(&snapshot));
    assert_eq!(session.decrypt(&reply_of(&out)).unwrap(), snapshot);

    fresh.env.now = 7_000;
    let out = fresh.text(1, r#"{"type":"phone-left"}"#);
    assert_eq!(
        out[0],
        BridgeOutput::Phone {
            connected: false,
            version: None
        }
    );
    assert_eq!(saved_phones(&out).phone.unwrap().last_seen_ms, 7_000);

    refused(&mut fresh, 1, &a, 33);
    fresh.text(1, r#"{"type":"phone-joined"}"#);
    let (_, out) = pair_phone(&mut fresh, 1, &c, None, 8, 34);
    let saved = saved_phones(&out);
    assert_eq!(saved.awaiting.unwrap().name, None);
}

fn send_of(message: &Message) -> BridgeInput {
    BridgeInput::Send {
        message: message_json(message),
    }
}

#[test]
fn a_revoked_phone_is_cut_off_and_refused() {
    let a = StaticKeypair::from_private([9; 32]);
    let b = StaticKeypair::from_private([10; 32]);
    let c = StaticKeypair::from_private([11; 32]);
    let d = StaticKeypair::from_private([12; 32]);
    let mut rig = Rig::new("wss://relay.test", Some(saved_with_paired(&a)));
    rig.sign_in();

    let (mut session, _, _) = open_phone_session(&mut rig, &a, None, 41);
    let subscribe = Message::Subscribe { thread: None };
    let out = rig.binary(1, &session.encrypt(&subscribe).unwrap());
    assert_eq!(
        out[0],
        BridgeOutput::Phone {
            connected: true,
            version: Some(PHONE_VERSION)
        }
    );

    let out = rig.feed(BridgeInput::Revoke {
        device: key_text(&a),
    });
    assert!(out.contains(&BridgeOutput::Phone {
        connected: false,
        version: None
    }));
    assert!(out.contains(&BridgeOutput::Close { conn: 1 }));
    assert_eq!(connect_of(&out).0, 2);
    let saved = saved_phones(&out);
    assert_eq!(saved.phone, None);
    assert!(saved.registry.is_revoked(&a.public));

    let snapshot = Message::StateSnapshot(StateSnapshot {
        seq: 1,
        projects: vec![],
        threads: vec![],
        transcript: None,
        cards: Vec::new(),
        mcp_waits: Vec::new(),
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits: Vec::new(),
        intent: None,
        workflow: None,
    });
    assert_eq!(rig.feed(send_of(&snapshot)), vec![]);
    rig.feed(BridgeInput::Opened { conn: 2 });
    rig.text(2, r#"{"type":"challenge","nonce":"n2"}"#);
    rig.text(2, r#"{"type":"ready","phone":false,"version":2}"#);
    refused(&mut rig, 2, &a, 42);
    assert_eq!(rig.feed(send_of(&snapshot)), vec![], "A has no session");

    // B pairs and awaits, then is declined.
    let desktop_conn = 2;
    rig.queue_random(&[6; 16]);
    let payload = pairing_of(&rig.feed(BridgeInput::CreatePairing));
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let (initiator, first) = initiate(
        &b,
        &desktop,
        SUPPORTED_VERSIONS,
        Some(&payload.secret),
        [43; 32],
    )
    .unwrap();
    let out = rig.binary(desktop_conn, &first);
    initiator.finish(&reply_of(&out)).unwrap();
    assert!(saved_phones(&out).awaiting.is_some());
    let out = rig.feed(BridgeInput::Revoke {
        device: key_text(&b),
    });
    assert!(out.contains(&BridgeOutput::Close { conn: 2 }));
    assert_eq!(connect_of(&out).0, 3);
    assert!(!out.iter().any(|o| matches!(o, BridgeOutput::Phone { .. })));
    let saved = saved_phones(&out);
    assert_eq!(saved.awaiting, None);
    assert!(saved.registry.is_revoked(&b.public));

    // C awaits, leaves, and D pairs with another secret: C is revoked.
    rig.feed(BridgeInput::Opened { conn: 3 });
    rig.text(3, r#"{"type":"challenge","nonce":"n3"}"#);
    rig.text(3, r#"{"type":"ready","phone":false,"version":2}"#);
    let (_, out) = pair_phone(&mut rig, 3, &c, Some("C"), 7, 44);
    assert_eq!(saved_phones(&out).awaiting.unwrap().key, key_text(&c));
    rig.text(3, r#"{"type":"phone-left"}"#);
    let (_, out) = pair_phone(&mut rig, 3, &d, Some("D"), 8, 45);
    let saved = saved_phones(&out);
    assert_eq!(saved.awaiting.unwrap().key, key_text(&d));
    assert!(saved.registry.is_revoked(&c.public));
    assert!(!saved.registry.is_revoked(&d.public));

    declining_the_awaiting_phone_revokes_the_paired_phone(&mut rig, &d);
}

/// D is paired on connection 3, E pairs and awaits, and E is declined: D and E are both revoked.
fn declining_the_awaiting_phone_revokes_the_paired_phone(rig: &mut Rig, d: &StaticKeypair) {
    // D is confirmed, E pairs and awaits, and E is declined: D and E are both revoked.
    let evan = StaticKeypair::from_private([13; 32]);
    rig.feed(BridgeInput::Confirm {
        device: key_text(d),
    });
    rig.text(3, r#"{"type":"phone-joined"}"#);
    let (_, out) = pair_phone(rig, 3, &evan, Some("E"), 10, 46);
    let saved = saved_phones(&out);
    assert_eq!(saved.phone.unwrap().key, key_text(d));
    assert_eq!(saved.awaiting.unwrap().key, key_text(&evan));
    let out = rig.feed(BridgeInput::Revoke {
        device: key_text(&evan),
    });
    let drops = control_texts(&out);
    assert!(
        drops.contains(
            &serde_json::json!({"type":"drop","phone":PairingSecret([10; 16]).phone_id()})
        ),
        "{drops:?}"
    );
    let saved = saved_phones(&out);
    assert_eq!(saved.phone, None);
    assert_eq!(saved.awaiting, None);
    assert!(saved.registry.is_revoked(&d.public));
    assert!(saved.registry.is_revoked(&evan.public));
    assert_eq!(
        out.iter()
            .filter(|o| matches!(o, BridgeOutput::Close { .. }))
            .count(),
        1,
        "one reconnect"
    );
    let (conn, _) = connect_of(&out);
    rig.feed(BridgeInput::Opened { conn });
    rig.text(conn, r#"{"type":"challenge","nonce":"n4"}"#);
    rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
    refused(rig, conn, d, 47);
}

#[test]
fn the_relay_stays_unreachable_until_ready() {
    fn statuses(outputs: &[BridgeOutput]) -> Vec<RelayStatus> {
        outputs
            .iter()
            .filter_map(|o| match o {
                BridgeOutput::Status { status } => Some(*status),
                _ => None,
            })
            .collect()
    }
    let mut rig = Rig::new("wss://relay.test", None);
    let out = rig.feed(BridgeInput::Start);
    assert_eq!(statuses(&out), vec![RelayStatus::Connecting]);

    rig.queue_random(&0u32.to_le_bytes());
    let out = rig.closed(1);
    assert_eq!(statuses(&out), vec![]);

    // A wake between the two failures does not erase the first one.
    let out = rig.feed(BridgeInput::Resume);
    let (conn, _) = connect_of(&out);
    assert_eq!(conn, 2);
    assert_eq!(statuses(&out), vec![]);
    rig.queue_random(&0u32.to_le_bytes());
    let out = rig.closed(conn);
    assert_eq!(statuses(&out), vec![RelayStatus::Unreachable]);

    let out = rig.feed(BridgeInput::Resume);
    let (conn, _) = connect_of(&out);
    assert_eq!(conn, 3);
    assert_eq!(statuses(&out), vec![]);
    rig.queue_random(&0u32.to_le_bytes());
    let out = rig.closed(conn);
    assert_eq!(statuses(&out), vec![]);
    let (retry, _) = timer_of(&out);
    let out = rig.timer(retry);
    let (conn, _) = connect_of(&out);
    assert_eq!(conn, 4);
    assert_eq!(statuses(&out), vec![]);

    rig.feed(BridgeInput::Opened { conn });
    rig.text(conn, r#"{"type":"challenge","nonce":"n4"}"#);
    let out = rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
    assert_eq!(statuses(&out), vec![RelayStatus::Connected]);
    rig.queue_random(&0u32.to_le_bytes());
    let out = rig.closed(conn);
    assert_eq!(statuses(&out), vec![RelayStatus::Reconnecting]);
}

fn control_texts(outputs: &[BridgeOutput]) -> Vec<serde_json::Value> {
    outputs
        .iter()
        .filter_map(|o| match o {
            BridgeOutput::SendText { text, .. } if text != "ping" => {
                Some(serde_json::from_str(text).expect("control text is JSON"))
            }
            _ => None,
        })
        .collect()
}

#[test]
fn the_admit_follows_the_pairing_code_and_revoke_drops_the_saved_relay_id() {
    let b = StaticKeypair::from_private([10; 32]);
    let mut rig = Rig::new("wss://relay.test", None);
    rig.sign_in();

    rig.queue_random(&[5; 16]);
    let out = rig.feed(BridgeInput::CreatePairing);
    let payload = pairing_of(&out);
    let id = payload.secret.phone_id();
    assert_eq!(
        control_texts(&out),
        vec![serde_json::json!({"type":"admit","phone":id,"ms":300_000})]
    );

    rig.env.now += 100_000;
    let (retry, _) = timer_of(&rig.closed(1));
    let out = rig.timer(retry);
    let (conn, _) = connect_of(&out);
    rig.feed(BridgeInput::Opened { conn });
    rig.text(conn, r#"{"type":"challenge","nonce":"n2"}"#);
    let out = rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
    assert_eq!(
        control_texts(&out),
        vec![serde_json::json!({"type":"admit","phone":id,"ms":200_000})]
    );

    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let (initiator, first) = initiate_with_name(
        &b,
        &desktop,
        SUPPORTED_VERSIONS,
        Some(&payload.secret),
        Some("B"),
        [43; 32],
    )
    .unwrap();
    let out = rig.binary(conn, &first);
    initiator.finish(&reply_of(&out)).unwrap();
    assert_eq!(
        control_texts(&out),
        vec![serde_json::json!({"type":"admit","phone":id,"ms":0})]
    );
    assert_eq!(
        saved_phones(&out).awaiting.unwrap().relay_id.as_deref(),
        Some(id.as_str())
    );

    let out = rig.feed(BridgeInput::Revoke {
        device: key_text(&b),
    });
    assert_eq!(
        control_texts(&out),
        vec![serde_json::json!({"type":"drop","phone":id})]
    );
    let drop_at = out
        .iter()
        .position(|o| matches!(o, BridgeOutput::SendText { text, .. } if text.contains("drop")))
        .unwrap();
    let close_at = out
        .iter()
        .position(|o| matches!(o, BridgeOutput::Close { .. }))
        .unwrap();
    assert!(drop_at < close_at, "drop comes before the close");

    let (conn, _) = connect_of(&out);
    rig.feed(BridgeInput::Opened { conn });
    rig.text(conn, r#"{"type":"challenge","nonce":"n3"}"#);
    let out = rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
    assert!(
        control_texts(&out).is_empty(),
        "a used secret is not admitted again"
    );

    let p = StaticKeypair::from_private([9; 32]);
    let mut rig = Rig::new("wss://relay.test", Some(saved_with_paired(&p)));
    rig.sign_in();
    let out = rig.feed(BridgeInput::Revoke {
        device: key_text(&p),
    });
    assert!(control_texts(&out).is_empty());
    assert!(saved_phones(&out).registry.is_revoked(&p.public));
}

fn pending_secrets(saved: &SavedPhones) -> Vec<serde_json::Value> {
    serde_json::to_value(&saved.registry).unwrap()["pairings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["secret"].clone())
        .collect()
}

fn secret_json(secret: &PairingSecret) -> serde_json::Value {
    serde_json::to_value(secret).unwrap()
}

fn pairing_with_id(outputs: &[BridgeOutput]) -> (PairingPayload, String) {
    let ids: Vec<_> = outputs
        .iter()
        .filter_map(|o| match o {
            BridgeOutput::Pairing { phone_id, .. } => Some(phone_id.clone()),
            _ => None,
        })
        .collect();
    assert_eq!(ids.len(), 1);
    (pairing_of(outputs), ids[0].clone())
}

fn cancel(rig: &mut Rig, phone: &str) -> Vec<BridgeOutput> {
    rig.feed(BridgeInput::CancelPairing {
        phone: phone.into(),
    })
}

#[expect(
    clippy::many_single_char_names,
    clippy::similar_names,
    reason = "short names mirror the phones in the scenario"
)]
#[test]
fn a_cancelled_pairing_code_is_refused_and_its_admit_ends() {
    let p = StaticKeypair::from_private([9; 32]);
    let mut rig = Rig::new("wss://relay.test", Some(saved_with_paired(&p)));
    rig.sign_in();

    rig.queue_random(&[5; 16]);
    let (x, x_id) = pairing_with_id(&rig.feed(BridgeInput::CreatePairing));
    rig.queue_random(&[6; 16]);
    let (y, y_id) = pairing_with_id(&rig.feed(BridgeInput::CreatePairing));
    assert_eq!(x_id, x.secret.phone_id());
    assert_eq!(y_id, y.secret.phone_id());

    let out = cancel(&mut rig, &x_id);
    assert!(control_texts(&out).is_empty());
    assert!(
        !out.iter()
            .any(|o| matches!(o, BridgeOutput::SendText { .. }))
    );
    let saved = saved_phones(&out);
    assert_eq!(pending_secrets(&saved), vec![secret_json(&y.secret)]);

    let out = cancel(&mut rig, &y_id);
    assert_eq!(
        control_texts(&out),
        vec![serde_json::json!({"type":"admit","phone":y_id,"ms":0})]
    );
    assert!(pending_secrets(&saved_phones(&out)).is_empty());

    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    for (payload, key, seed) in [(&x, [20u8; 32], 31u8), (&y, [21; 32], 32)] {
        let phone = StaticKeypair::from_private(key);
        let (initiator, first) = initiate(
            &phone,
            &desktop,
            SUPPORTED_VERSIONS,
            Some(&payload.secret),
            [seed; 32],
        )
        .unwrap();
        let out = rig.binary(1, &first);
        assert!(initiator.finish(&reply_of(&out)).is_err());
        assert!(saved_of(&out).is_none_or(|j| {
            serde_json::from_str::<SavedPhones>(&j)
                .unwrap()
                .awaiting
                .is_none()
        }));
    }

    rig.queue_random(&[7; 16]);
    let (_, z_id) = pairing_with_id(&rig.feed(BridgeInput::CreatePairing));
    let (retry, _) = timer_of(&rig.closed(1));
    let out = cancel(&mut rig, &z_id);
    assert!(
        !out.iter()
            .any(|o| matches!(o, BridgeOutput::SendText { .. }))
    );
    rig.queue_random(&[8; 16]);
    let (_, z2_id) = pairing_with_id(&rig.feed(BridgeInput::CreatePairing));
    let out = rig.timer(retry);
    let (conn, _) = connect_of(&out);
    rig.feed(BridgeInput::Opened { conn });
    rig.text(conn, r#"{"type":"challenge","nonce":"n2"}"#);
    let out = cancel(&mut rig, &z2_id);
    assert!(
        !out.iter()
            .any(|o| matches!(o, BridgeOutput::SendText { .. }))
    );
    let out = rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
    assert!(control_texts(&out).is_empty());

    let w = StaticKeypair::from_private([11; 32]);
    let mut rig = Rig::new("wss://relay.test", Some(saved_with_paired(&p)));
    rig.sign_in();
    rig.queue_random(&[12; 16]);
    let (v, v_id) = pairing_with_id(&rig.feed(BridgeInput::CreatePairing));
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let (initiator, first) = initiate_with_name(
        &w,
        &desktop,
        SUPPORTED_VERSIONS,
        Some(&v.secret),
        Some("W"),
        [44; 32],
    )
    .unwrap();
    let out = rig.binary(1, &first);
    initiator.finish(&reply_of(&out)).unwrap();
    let saved = saved_phones(&out);
    assert_eq!(saved.awaiting.map(|a| a.key), Some(key_text(&w)));
    assert_eq!(saved.phone.map(|a| a.key), Some(key_text(&p)));
    assert!(saved.registry.is_known(&p.public));
    assert!(saved.registry.is_known(&w.public));
    assert!(cancel(&mut rig, &v_id).is_empty());
    assert!(cancel(&mut rig, "no-such-id-at-all-0000").is_empty());
}

#[test]
fn a_new_bridge_drops_pending_pairing_secrets() {
    let p = StaticKeypair::from_private([9; 32]);
    let w = StaticKeypair::from_private([11; 32]);
    let mut rig = Rig::new("wss://relay.test", Some(saved_with_paired(&p)));
    rig.sign_in();
    let (_, out) = pair_phone(&mut rig, 1, &w, Some("W"), 8, 40);
    assert!(saved_phones(&out).awaiting.is_some());
    rig.queue_random(&[5; 16]);
    let (x, _) = pairing_with_id(&rig.feed(BridgeInput::CreatePairing));
    rig.queue_random(&[6; 16]);
    let out = rig.feed(BridgeInput::CreatePairing);
    let (y, _) = pairing_with_id(&out);
    let saved = saved_phones(&out);
    assert_eq!(
        pending_secrets(&saved),
        vec![secret_json(&x.secret), secret_json(&y.secret)]
    );
    let saved_json = serde_json::to_string(&saved).unwrap();

    let mut rig = Rig::new("wss://relay.test", Some(saved_json));
    let out = rig.feed(BridgeInput::Start);
    let saved = saved_phones(&out);
    assert!(pending_secrets(&saved).is_empty());
    assert_eq!(
        saved.awaiting.as_ref().map(|a| a.key.clone()),
        Some(key_text(&w))
    );
    rig.feed(BridgeInput::Opened { conn: 1 });
    rig.text(1, r#"{"type":"challenge","nonce":"n1"}"#);
    let out = rig.text(1, r#"{"type":"ready","phone":false,"version":2}"#);
    assert!(control_texts(&out).is_empty());

    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    for (payload, key, seed) in [(&x, [20u8; 32], 50u8), (&y, [21; 32], 52)] {
        let phone = StaticKeypair::from_private(key);
        let (initiator, first) = initiate(
            &phone,
            &desktop,
            SUPPORTED_VERSIONS,
            Some(&payload.secret),
            [seed; 32],
        )
        .unwrap();
        let out = rig.binary(1, &first);
        assert!(initiator.finish(&reply_of(&out)).is_err());
    }
    open_phone_session(&mut rig, &w, None, 51);
}

fn push_input(thread: &str) -> BridgeInput {
    BridgeInput::Push {
        thread: thread.into(),
        title: "Fix login".into(),
        body: "Approve the design?".into(),
        quick: None,
    }
}

/// The `push` texts' `sealed` values must open for `thread` with the phone's key.
fn assert_sealed(push: &serde_json::Value, phone: &StaticKeypair, thread: &str, token: &str) {
    let object = push.as_object().expect("a push is an object");
    let mut keys: Vec<&str> = object.keys().map(String::as_str).collect();
    keys.sort_unstable();
    assert_eq!(keys, ["badge", "sealed", "thread", "token", "type"]);
    assert_eq!(push["badge"], 2);
    assert_eq!(push["type"], "push");
    assert_eq!(push["token"], token);
    assert_eq!(push["thread"], thread);
    let text = push.to_string();
    assert!(!text.contains("Fix login") && !text.contains("Approve the design?"));
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    assert_eq!(
        open_notice(phone, &desktop, thread, push["sealed"].as_str().unwrap()),
        Some(Notice {
            title: "Fix login".into(),
            body: "Approve the design?".into(),
            quick: None,
        })
    );
}

fn pushes(outputs: &[BridgeOutput]) -> Vec<serde_json::Value> {
    control_texts(outputs)
        .into_iter()
        .filter(|v| v["type"] == "push")
        .collect()
}

fn holds_push_registration(outputs: &[BridgeOutput]) -> bool {
    outputs.iter().any(|o| {
        matches!(o, BridgeOutput::Received { message } if message.contains("push_registration"))
    })
}

#[test]
fn a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it() {
    let t1 = "ab".repeat(32);
    let t2 = "0f".repeat(40);
    let b = StaticKeypair::from_private([12; 32]);
    let mut rig = Rig::new("wss://relay.test", None);
    rig.sign_in();
    let mut all = Vec::new();

    let (mut session, out) = pair_phone(&mut rig, 1, &b, Some("B"), 7, 40);
    all.extend(out);
    let register = |session: &mut Session, token: &str| {
        session
            .encrypt(&Message::PushRegistration {
                token: token.into(),
            })
            .unwrap()
    };
    let out = rig.binary(1, &register(&mut session, &t1));
    let saved = saved_phones(&out);
    all.extend(out);
    assert_eq!(
        saved
            .awaiting
            .as_ref()
            .and_then(|p| p.push_token.as_deref()),
        Some(t1.as_str())
    );
    rig.feed(badge_input(2, &[]));
    let out = rig.feed(push_input("w1:s1"));
    assert!(pushes(&out).is_empty(), "no push for an awaiting phone");
    all.extend(out);

    let out = rig.feed(BridgeInput::Confirm {
        device: key_text(&b),
    });
    all.extend(out);
    let out = rig.feed(push_input("w1:s1"));
    let sent = pushes(&out);
    assert_eq!(sent.len(), 1);
    assert_sealed(&sent[0], &b, "w1:s1", &t1);
    all.extend(out);

    let out = rig.binary(1, &register(&mut session, "not-hex"));
    if let Some(saved) = saved_of(&out) {
        let saved: SavedPhones = serde_json::from_str(&saved).unwrap();
        assert_ne!(
            saved.phone.and_then(|p| p.push_token).as_deref(),
            Some("not-hex"),
            "an invalid token is not saved"
        );
    }
    all.extend(out);
    let out = rig.feed(push_input("w1:s1"));
    let sent = pushes(&out);
    assert_eq!(sent.len(), 1, "an invalid token leaves T1 in place");
    assert_sealed(&sent[0], &b, "w1:s1", &t1);
    all.extend(out);
    let out = rig.binary(1, &register(&mut session, &t2));
    all.extend(out);
    let out = rig.feed(push_input("w2:s2"));
    let sent = pushes(&out);
    assert_eq!(sent.len(), 1);
    assert_sealed(&sent[0], &b, "w2:s2", &t2);
    all.extend(out);
    assert!(
        !holds_push_registration(&all),
        "push_registration reached main"
    );

    let revoke = rig.feed(BridgeInput::Revoke {
        device: key_text(&b),
    });
    let after = rig.feed(push_input("w2:s2"));
    assert!(pushes(&revoke).is_empty() && pushes(&after).is_empty());
    let last = saved_of(&revoke).expect("revoke reports saved phones");
    let saved: SavedPhones = serde_json::from_str(&last).unwrap();
    assert!(saved.phone.is_none() && saved.awaiting.is_none());
    assert!(!last.contains(&t1) && !last.contains(&t2));
}

/// A known phone opens a session on `conn` without a secret and sends `subscribe` for T; returns the bridge's outputs for that frame.
fn reconnect_phone(rig: &mut Rig, conn: u32, phone: &StaticKeypair, seed: u8) -> Vec<BridgeOutput> {
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let (initiator, first) =
        initiate(phone, &desktop, SUPPORTED_VERSIONS, None, [seed; 32]).unwrap();
    let out = rig.binary(conn, &first);
    let mut session = initiator
        .finish(&reply_of(&out))
        .expect("the reply is accepted");
    let subscribe = Message::Subscribe {
        thread: Some("t".into()),
    };
    let frame = session.encrypt(&subscribe).unwrap();
    rig.binary(conn, &frame)
}

fn has_phone_back(out: Vec<BridgeOutput>) {
    let subscribe = Message::Subscribe {
        thread: Some("t".into()),
    };
    let out: Vec<_> = out
        .into_iter()
        .filter(|o| !matches!(o, BridgeOutput::Saved { .. }))
        .collect();
    assert_eq!(
        out,
        vec![
            BridgeOutput::Phone {
                connected: true,
                version: Some(PHONE_VERSION)
            },
            BridgeOutput::Received {
                message: message_json(&subscribe)
            },
        ]
    );
}

/// Opens connection `conn` and signs in with the relay saying whether a phone is there.
fn sign_in_again(rig: &mut Rig, conn: u32, phone_there: bool) {
    rig.feed(BridgeInput::Opened { conn });
    rig.text(conn, r#"{"type":"challenge","nonce":"n2"}"#);
    let ready = format!(r#"{{"type":"ready","phone":{phone_there},"version":2}}"#);
    let out = rig.text(conn, &ready);
    assert_eq!(
        out,
        vec![BridgeOutput::Status {
            status: RelayStatus::Connected
        }]
    );
}

#[test]
fn after_mac_sleep_and_wake_the_bridge_reconnects_at_once() {
    let phone = StaticKeypair::from_private([9; 32]);
    let mut rig = Rig::new("wss://relay.test", Some(saved_with_paired(&phone)));
    rig.sign_in();
    has_phone_back(reconnect_phone(&mut rig, 1, &phone, 11));

    rig.env.now += 3_600_000;
    let out = rig.timer(1);
    let pings = out
        .iter()
        .filter(|o| matches!(o, BridgeOutput::SendText { .. }))
        .count();
    assert!(pings <= 1);
    assert!(!out.contains(&BridgeOutput::Close { conn: 1 }));

    let out = rig.feed(BridgeInput::Resume);
    assert!(out.contains(&BridgeOutput::Close { conn: 1 }));
    assert!(out.contains(&BridgeOutput::Phone {
        connected: false,
        version: None
    }));
    assert_eq!(connect_of(&out).0, 2);
    assert!(out.contains(&BridgeOutput::Status {
        status: RelayStatus::Reconnecting
    }));
    let timers: Vec<_> = out
        .iter()
        .filter_map(|o| match o {
            BridgeOutput::Timer { ms, .. } => Some(*ms),
            _ => None,
        })
        .collect();
    assert_eq!(timers, vec![5000], "only the heartbeat, no retry timer");

    assert_eq!(rig.closed(1), vec![]);
    assert_eq!(
        rig.text(1, r#"{"type":"ready","phone":false,"version":2}"#),
        vec![]
    );
    sign_in_again(&mut rig, 2, true);
    has_phone_back(reconnect_phone(&mut rig, 2, &phone, 12));
}

#[test]
fn after_a_relay_redeploy_the_bridge_reconnects() {
    let phone = StaticKeypair::from_private([9; 32]);
    let mut rig = Rig::new("wss://relay.test", Some(saved_with_paired(&phone)));
    rig.sign_in();
    has_phone_back(reconnect_phone(&mut rig, 1, &phone, 11));

    rig.queue_random(&0u32.to_le_bytes());
    let out = rig.feed(BridgeInput::Closed {
        conn: 1,
        code: 1001,
    });
    assert!(out.contains(&BridgeOutput::Phone {
        connected: false,
        version: None
    }));
    assert!(out.contains(&BridgeOutput::Status {
        status: RelayStatus::Reconnecting
    }));
    let (retry, ms) = timer_of(&out);
    assert!(ms <= 1000, "delay {ms}");
    let out = rig.timer(retry);
    let (conn, url) = connect_of(&out);
    assert_eq!(conn, 2);
    assert_eq!(
        url,
        format!("wss://relay.test/v1/rooms/{}/desktop", room_id())
    );
    sign_in_again(&mut rig, 2, false);
    assert_eq!(rig.text(2, r#"{"type":"phone-joined"}"#), vec![]);
    has_phone_back(reconnect_phone(&mut rig, 2, &phone, 12));
}

#[test]
fn after_a_network_switch_the_bridge_drops_the_silent_socket_and_reconnects() {
    let phone = StaticKeypair::from_private([9; 32]);
    let mut rig = Rig::new("wss://relay.test", Some(saved_with_paired(&phone)));
    rig.sign_in();
    has_phone_back(reconnect_phone(&mut rig, 1, &phone, 11));

    let mut tick = 1;
    for _ in 0..2 {
        let out = rig.timer(tick);
        assert!(!out.contains(&BridgeOutput::Close { conn: 1 }));
        tick = timer_of(&out).0;
    }
    rig.queue_random(&0u32.to_le_bytes());
    let out = rig.timer(tick);
    assert!(out.contains(&BridgeOutput::Close { conn: 1 }));
    assert!(out.contains(&BridgeOutput::Phone {
        connected: false,
        version: None
    }));
    let (retry, ms) = timer_of(&out);
    assert!(ms <= 1000, "delay {ms}");
    let out = rig.timer(retry);
    assert_eq!(connect_of(&out).0, 2);
    sign_in_again(&mut rig, 2, true);
    has_phone_back(reconnect_phone(&mut rig, 2, &phone, 12));
}

fn badge_input(count: u32, done: &[&str]) -> BridgeInput {
    BridgeInput::Badge {
        count,
        done: done.iter().map(|id| (*id).to_string()).collect(),
    }
}

/// The texts of the outputs that carry a badge, in order: `badge` texts and `push` texts.
fn badge_texts(outputs: &[BridgeOutput]) -> Vec<serde_json::Value> {
    control_texts(outputs)
        .into_iter()
        .filter(|v| v["type"] == "badge" || v["type"] == "push")
        .collect()
}

/// The id of the badge timer (1000 ms) among the outputs, if one was started.
fn badge_timer_of(outputs: &[BridgeOutput]) -> Option<u32> {
    outputs.iter().find_map(|o| match o {
        BridgeOutput::Timer { id, ms: 1000 } => Some(*id),
        _ => None,
    })
}

fn push_with_thread(rig: &mut Rig, thread: &str) -> Vec<serde_json::Value> {
    badge_texts(&rig.feed(push_input(thread)))
}

#[test]
fn a_pushs_quick_answer_is_sealed_and_a_too_long_one_is_left_out() {
    let token = "ab".repeat(32);
    let b = StaticKeypair::from_private([12; 32]);
    let mut rig = Rig::new("wss://relay.test", None);
    rig.sign_in();
    let (mut session, _) = pair_phone(&mut rig, 1, &b, Some("B"), 7, 40);
    let register = session
        .encrypt(&Message::PushRegistration {
            token: token.clone(),
        })
        .unwrap();
    rig.binary(1, &register);
    rig.feed(BridgeInput::Confirm {
        device: key_text(&b),
    });

    let push = |options: Vec<String>| BridgeInput::Push {
        thread: "w1:f".into(),
        title: "Fix login".into(),
        body: "PR #21 is ready. Merge it?".into(),
        quick: Some(PushQuickAnswer {
            thread: "w1:l".into(),
            card: "r1".into(),
            options,
        }),
    };
    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let opens_to = |sent: &serde_json::Value, quick: Option<NoticeQuickAnswer>| {
        let object = sent.as_object().expect("a push is an object");
        let mut keys: Vec<&str> = object.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(keys, ["sealed", "thread", "token", "type"]);
        assert_eq!(sent["thread"], "w1:f");
        let sealed = sent["sealed"].as_str().unwrap();
        assert!(sealed.chars().count() <= 3000);
        assert_eq!(
            open_notice(&b, &desktop, "w1:f", sealed),
            Some(Notice {
                title: "Fix login".into(),
                body: "PR #21 is ready. Merge it?".into(),
                quick,
            })
        );
    };

    let options: Vec<String> = ["Merge and archive", "Merge, keep open", "Not yet"]
        .map(String::from)
        .into();
    let sent = pushes(&rig.feed(push(options.clone())));
    assert_eq!(sent.len(), 1);
    let text = sent[0].to_string();
    for secret in [
        "Fix login",
        "Merge it?",
        "Merge and archive",
        "Not yet",
        "r1",
        "w1:l",
    ] {
        assert!(!text.contains(secret), "{secret} is readable in {text}");
    }
    opens_to(
        &sent[0],
        Some(NoticeQuickAnswer {
            thread: "w1:l".into(),
            card: "r1".into(),
            options,
        }),
    );

    let long: Vec<String> = (0..3)
        .map(|i| format!("{i}{}", "\u{1}".repeat(299)))
        .collect();
    let sent = pushes(&rig.feed(push(long)));
    assert_eq!(sent.len(), 1);
    opens_to(&sent[0], None);
}

#[test]
#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
fn a_badge_text_goes_out_only_when_the_phone_is_still_out_of_date_after_a_short_delay() {
    let t1 = "ab".repeat(32);
    let t2 = "0f".repeat(40);
    let b = StaticKeypair::from_private([12; 32]);
    let mut rig = Rig::new("wss://relay.test", None);
    rig.sign_in();
    let (mut session, _) = pair_phone(&mut rig, 1, &b, Some("B"), 7, 40);
    let frame = session
        .encrypt(&Message::PushRegistration { token: t1.clone() })
        .unwrap();
    rig.binary(1, &frame);
    rig.feed(BridgeInput::Confirm {
        device: key_text(&b),
    });
    let json = |text: String| serde_json::from_str::<serde_json::Value>(&text).unwrap();
    let plain = |token: &str, badge: u32| {
        json(format!(
            r#"{{"type":"badge","token":"{token}","badge":{badge}}}"#
        ))
    };
    let with_done = |token: &str, badge: u32, done: &str| {
        json(format!(
            r#"{{"type":"badge","token":"{token}","badge":{badge},"done":{done}}}"#
        ))
    };

    let out = rig.feed(badge_input(2, &[]));
    assert!(badge_texts(&out).is_empty());
    let timer = badge_timer_of(&out).expect("a badge timer starts");
    assert_eq!(badge_texts(&rig.timer(timer)), vec![plain(&t1, 2)]);

    let out = rig.feed(badge_input(2, &[]));
    assert!(badge_texts(&out).is_empty() && badge_timer_of(&out).is_none());

    let out = rig.feed(badge_input(3, &[]));
    let timer = badge_timer_of(&out).expect("a badge timer starts");
    let sent = push_with_thread(&mut rig, "w1:s1");
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0]["type"], "push");
    assert_eq!(sent[0]["badge"], 3);
    assert!(badge_texts(&rig.timer(timer)).is_empty());

    let out = rig.feed(badge_input(2, &["w1:s1"]));
    let timer = badge_timer_of(&out).expect("a badge timer starts");
    let sent = push_with_thread(&mut rig, "w1:s2");
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0]["badge"], 2);
    assert_eq!(
        badge_texts(&rig.timer(timer)),
        vec![with_done(&t1, 2, r#"["w1:s1"]"#)]
    );

    let out = rig.feed(badge_input(1, &["w1:s2"]));
    let timer = badge_timer_of(&out).expect("a badge timer starts");
    assert!(badge_texts(&rig.feed(badge_input(2, &[]))).is_empty());
    let sent = push_with_thread(&mut rig, "w1:s2");
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0]["badge"], 2);
    assert!(
        badge_texts(&rig.timer(timer)).is_empty(),
        "a fresh alert drops the stale dismissal of its thread"
    );

    let out = rig.closed(1);
    let (retry, _) = timer_of(&out);
    assert!(badge_texts(&out).is_empty());
    for input in [badge_input(2, &["w1:s3"]), badge_input(2, &["w1:s4"])] {
        let out = rig.feed(input);
        assert!(badge_texts(&out).is_empty() && badge_timer_of(&out).is_none());
    }
    let out = rig.timer(retry);
    let (conn, _) = connect_of(&out);
    assert!(badge_texts(&rig.feed(BridgeInput::Opened { conn })).is_empty());
    assert!(badge_texts(&rig.text(conn, r#"{"type":"challenge","nonce":"n2"}"#)).is_empty());
    let out = rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
    assert!(badge_texts(&out).is_empty());
    let timer = badge_timer_of(&out).expect("a badge timer starts after ready");
    assert_eq!(
        badge_texts(&rig.timer(timer)),
        vec![with_done(&t1, 2, r#"["w1:s3","w1:s4"]"#)]
    );

    let out = rig.closed(conn);
    let (retry, _) = timer_of(&out);
    let out = rig.timer(retry);
    let (conn, _) = connect_of(&out);
    rig.feed(BridgeInput::Opened { conn });
    rig.text(conn, r#"{"type":"challenge","nonce":"n3"}"#);
    let out = rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
    let timer = badge_timer_of(&out).expect("a badge timer starts after ready");
    assert_eq!(badge_texts(&rig.timer(timer)), vec![plain(&t1, 2)]);

    let ids: Vec<String> = (0..25).map(|i| format!("w9:{i:02}")).collect();
    let refs: Vec<&str> = ids.iter().map(String::as_str).collect();
    let out = rig.feed(badge_input(0, &refs));
    let timer = badge_timer_of(&out).expect("a badge timer starts");
    let out = rig.timer(timer);
    let first = badge_texts(&out);
    assert_eq!(first.len(), 1);
    assert_eq!(first[0]["badge"], 0);
    assert_eq!(first[0]["done"], serde_json::json!(&ids[..20]));
    let timer = badge_timer_of(&out).expect("the leftover ids start a timer");
    let rest = badge_texts(&rig.timer(timer));
    assert_eq!(rest.len(), 1);
    assert_eq!(rest[0]["badge"], 0);
    assert_eq!(rest[0]["done"], serde_json::json!(&ids[20..]));

    let desktop = StaticKeypair::from_private(NOISE_KEY).public;
    let (initiator, first) = initiate(&b, &desktop, SUPPORTED_VERSIONS, None, [60; 32]).unwrap();
    let out = rig.binary(conn, &first);
    let mut session = initiator.finish(&reply_of(&out)).unwrap();
    let frame = session
        .encrypt(&Message::PushRegistration { token: t2.clone() })
        .unwrap();
    let out = rig.binary(conn, &frame);
    assert!(badge_texts(&out).is_empty());
    let timer = badge_timer_of(&out).expect("a badge timer starts for the new token");
    assert_eq!(badge_texts(&rig.timer(timer)), vec![plain(&t2, 0)]);

    rig.feed(BridgeInput::Revoke {
        device: key_text(&b),
    });
    let out = rig.feed(badge_input(4, &["w1:s5"]));
    assert!(badge_texts(&out).is_empty() && badge_timer_of(&out).is_none());
}

fn saved_with_relay_phones(
    paired: Option<(&StaticKeypair, Option<&str>)>,
    awaiting: Option<(&StaticKeypair, Option<&str>)>,
    token: Option<&str>,
) -> String {
    let anchor = paired.or(awaiting).expect("a phone").0;
    let mut saved: SavedPhones = serde_json::from_str(&registry_knowing(anchor)).unwrap();
    let make = |phone: &StaticKeypair, id: Option<&str>| PhoneRecord {
        relay_id: id.map(str::to_string),
        ..record(phone, Some("X"), 500)
    };
    saved.phone = paired.map(|(phone, id)| make(phone, id));
    saved.awaiting = awaiting.map(|(phone, id)| make(phone, id));
    if let (Some(phone), Some(token)) = (saved.phone.as_mut(), token) {
        phone.push_token = Some(token.into());
    }
    serde_json::to_string(&saved).unwrap()
}

fn drops(outputs: &[BridgeOutput]) -> Vec<String> {
    control_texts(outputs)
        .into_iter()
        .filter(|v| v["type"] == "drop")
        .map(|v| v["phone"].as_str().unwrap().to_string())
        .collect()
}

fn ready_with(known: &str) -> String {
    format!(r#"{{"type":"ready","phone":false,"known":{known},"version":2}}"#)
}

#[test]
fn a_phone_the_relay_does_not_know_is_forgotten_and_gets_no_push() {
    let token = "ab".repeat(32);
    let p = StaticKeypair::from_private([11; 32]);
    let q = StaticKeypair::from_private([12; 32]);
    let saved = saved_with_relay_phones(
        Some((&p, Some("idP"))),
        Some((&q, Some("idQ"))),
        Some(&token),
    );
    let mut rig = Rig::new("wss://relay.test", Some(saved));
    rig.sign_in();
    let armed = badge_timer_of(&rig.feed(badge_input(2, &[]))).expect("the badge timer is armed");
    assert_eq!(pushes(&rig.feed(push_input("w1:s1"))).len(), 1);

    let out = rig.text(1, &ready_with(r#""idR""#));
    let saved = saved_phones(&out);
    assert!(saved.phone.is_none() && saved.awaiting.is_none());
    assert!(control_texts(&out).is_empty());
    assert!(pushes(&rig.feed(push_input("w1:s2"))).is_empty());
    let out = rig.feed(badge_input(3, &["w1:s1"]));
    assert!(badge_texts(&out).is_empty());
    assert!(badge_texts(&rig.timer(armed)).is_empty());
    if let Some(t) = badge_timer_of(&out) {
        assert!(badge_texts(&rig.timer(t)).is_empty());
    }

    let saved = saved_with_relay_phones(Some((&p, Some("idP"))), None, Some(&token));
    let mut rig = Rig::new("wss://relay.test", Some(saved));
    rig.sign_in();
    let out = rig.text(1, &ready_with(r#""idP""#));
    assert!(saved_of(&out).is_none() && drops(&out).is_empty());
    let out = rig.text(1, r#"{"type":"known","known":null}"#);
    assert!(saved_phones(&out).phone.is_none());
    assert!(control_texts(&out).is_empty());

    // A live phone's session ends, and the relay socket stays: no Close, no Connect, no drop.
    let saved = saved_with_relay_phones(Some((&p, Some("idP"))), None, Some(&token));
    let mut rig = Rig::new("wss://relay.test", Some(saved));
    rig.sign_in();
    reconnect_phone(&mut rig, 1, &p, 21);
    let out = rig.text(1, r#"{"type":"known","known":null}"#);
    assert!(
        out.iter().any(|o| matches!(
            o,
            BridgeOutput::Phone {
                connected: false,
                ..
            }
        )),
        "{out:?}"
    );
    assert!(
        !out.iter()
            .any(|o| matches!(o, BridgeOutput::Close { .. } | BridgeOutput::Connect { .. })),
        "{out:?}"
    );
    assert!(control_texts(&out).is_empty());
    assert!(saved_phones(&out).phone.is_none());

    // A paired phone with no relay id stays when the awaiting phone is forgotten.
    let mut saved: SavedPhones = serde_json::from_str(&saved_with_relay_phones(
        Some((&p, None)),
        Some((&q, Some("idQ"))),
        None,
    ))
    .unwrap();
    saved.registry = registry_knowing_all(&[&p, &q]);
    let paired = saved.phone.clone();
    let mut rig = Rig::new(
        "wss://relay.test",
        Some(serde_json::to_string(&saved).unwrap()),
    );
    rig.sign_in();
    let out = rig.text(1, &ready_with("null"));
    let saved = saved_phones(&out);
    assert_eq!(saved.phone, paired);
    assert!(saved.awaiting.is_none());
    let known = saved.registry.known_devices();
    assert!(known.contains(&p.public) && !known.contains(&q.public));
}

#[test]
fn the_bridge_keeps_phones_the_relay_knows_or_does_not_report() {
    let p = StaticKeypair::from_private([11; 32]);
    let q = StaticKeypair::from_private([12; 32]);
    let both = || saved_with_relay_phones(Some((&p, Some("idP"))), Some((&q, Some("idQ"))), None);
    let only_p = || saved_with_relay_phones(Some((&p, Some("idP"))), None, None);
    let untouched = |out: &[BridgeOutput]| saved_of(out).is_none() && drops(out).is_empty();
    let keeps = |saved: String, text: &str| {
        let mut rig = Rig::new("wss://relay.test", Some(saved));
        rig.sign_in();
        let out = rig.text(1, text);
        assert!(untouched(&out), "{text}: {out:?}");
    };
    keeps(both(), &ready_with(r#""idQ""#));
    keeps(only_p(), r#"{"type":"ready","phone":false,"version":2}"#);
    keeps(only_p(), r#"{"type":"ready","phone":false}"#);
    keeps(
        saved_with_relay_phones(Some((&p, None)), None, None),
        &ready_with("null"),
    );
}
