use data_encoding::BASE64URL_NOPAD;
use ed25519_dalek::{Signature, SigningKey};
use pi_remote_node::{Bridge, BridgeConfig, BridgeInput, BridgeOutput, Env, RelayStatus};
use pi_remote_protocol::{
    DeviceRegistry, Initiator, Message, PairingPayload, PairingSecret, SUPPORTED_VERSIONS, Session,
    StateSnapshot, StaticKeypair, initiate, respond,
};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;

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

fn config(relay_url: &str, registry: Option<String>) -> BridgeConfig {
    BridgeConfig {
        relay_url: relay_url.into(),
        noise_key: BASE64URL_NOPAD.encode(&NOISE_KEY),
        relay_key: BASE64URL_NOPAD.encode(&RELAY_SEED),
        registry,
    }
}

fn room_id() -> String {
    let key = SigningKey::from_bytes(&RELAY_SEED).verifying_key();
    BASE64URL_NOPAD.encode(&Sha256::digest(key.to_bytes()))
}

impl Rig {
    fn new(relay_url: &str, registry: Option<String>) -> Rig {
        Rig {
            bridge: Bridge::new(config(relay_url, registry)).expect("the config is valid"),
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
        let out = self.text(1, r#"{"type":"ready","phone":false}"#);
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

    let out = rig.text(conn, r#"{"type":"ready","phone":false}"#);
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
    rig.text(conn, r#"{"type":"ready","phone":false}"#);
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
    let out = rig.text(conn, r#"{"type":"ready","phone":false}"#);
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
    assert_eq!(rig.text(conn, r#"{"type":"ready","phone":false}"#), vec![]);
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
    serde_json::to_string(&registry).unwrap()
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
            BridgeOutput::Phone { connected: true },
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
    });
    let out = rig.feed(BridgeInput::Send {
        message: message_json(&snapshot),
    });
    assert_eq!(session.decrypt(&reply_of(&out)).unwrap(), snapshot);

    // The relay says a phone joined: the old session ends. A copy of the first message gets a
    // reply but proves nothing; a frame that does not decrypt changes nothing visible.
    let out = rig.text(1, r#"{"type":"phone-joined"}"#);
    assert_eq!(out, vec![BridgeOutput::Phone { connected: false }]);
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
    assert_eq!(out[0], BridgeOutput::Phone { connected: true });
    let out = rig.text(1, r#"{"type":"phone-left"}"#);
    assert_eq!(out, vec![BridgeOutput::Phone { connected: false }]);
    let out = rig.feed(BridgeInput::Send {
        message: message_json(&snapshot),
    });
    assert_eq!(out, vec![]);
}

fn registry_of(outputs: &[BridgeOutput]) -> Option<String> {
    outputs.iter().rev().find_map(|o| match o {
        BridgeOutput::Registry { registry } => Some(registry.clone()),
        _ => None,
    })
}

fn pairing_of(outputs: &[BridgeOutput]) -> PairingPayload {
    let payloads: Vec<_> = outputs
        .iter()
        .filter_map(|o| match o {
            BridgeOutput::Pairing { payload } => Some(payload.clone()),
            _ => None,
        })
        .collect();
    assert_eq!(payloads.len(), 1, "expected one pairing in {outputs:?}");
    PairingPayload::decode(&payloads[0]).expect("the payload decodes")
}

#[test]
fn a_phone_pairs_and_later_reconnects_from_the_reported_registry() {
    let phone = StaticKeypair::from_private([9; 32]);
    let mut rig = Rig::new("wss://relay.test", None);
    rig.sign_in();

    rig.queue_random(&[7; 16]);
    let out = rig.feed(BridgeInput::CreatePairing);
    let payload = pairing_of(&out);
    assert_eq!(payload.relay_url, "wss://relay.test");
    assert_eq!(payload.room_id, room_id());
    assert_eq!(
        payload.desktop_key,
        StaticKeypair::from_private(NOISE_KEY).public
    );
    assert_eq!(payload.secret, PairingSecret([7; 16]));
    let after_secret = registry_of(&out).expect("the registry is reported after a pairing secret");

    let (mut session, _, out) = open_phone_session(&mut rig, &phone, Some(&payload.secret), 21);
    let after_pairing = registry_of(&out).expect("the registry is reported after pairing");
    assert_ne!(after_pairing, after_secret);
    let subscribe = Message::Subscribe { thread: None };
    let out = rig.binary(1, &session.encrypt(&subscribe).unwrap());
    assert_eq!(out[0], BridgeOutput::Phone { connected: true });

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
    let last = registry_of(&out).expect("the expired secret changes the registry");

    // A new bridge from the last reported registry accepts the paired phone without a secret.
    let mut fresh = Rig::new("wss://relay.test", Some(last));
    fresh.sign_in();
    let (mut session, _, _) = open_phone_session(&mut fresh, &phone, None, 23);
    let out = fresh.binary(1, &session.encrypt(&subscribe).unwrap());
    assert_eq!(out[0], BridgeOutput::Phone { connected: true });
}
