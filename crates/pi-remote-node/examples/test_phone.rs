//! A test phone for the desktop bridge. It pairs or reconnects through a relay over plain `ws://`,
//! sends `subscribe` and waits for an encrypted `state_snapshot`.
//!
//! test_phone --payload <PIR:...> --key <64 hex chars> --phone-id <22 chars> [--pair] [--timeout-ms <ms>] [--hold-ms <ms>]

use pi_remote_protocol::{
    Initiator, Message, PairingPayload, SUPPORTED_VERSIONS, Session, StaticKeypair, initiate,
};
use std::io::Read;
use std::net::TcpStream;
use std::time::{Duration, Instant};
use tungstenite::stream::MaybeTlsStream;
use tungstenite::{Error as WsError, Message as Frame};

fn fail(reason: &str) -> ! {
    println!("PHONE_FAIL {reason}");
    std::process::exit(1);
}

fn seed() -> [u8; 32] {
    let mut seed = [0u8; 32];
    std::fs::File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut seed))
        .unwrap_or_else(|e| fail(&format!("no randomness: {e}")));
    seed
}

fn hex_key(text: &str) -> [u8; 32] {
    if text.len() != 64 || !text.is_ascii() {
        fail("--key must be 64 hex characters");
    }
    let mut key = [0u8; 32];
    for (i, byte) in key.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&text[i * 2..i * 2 + 2], 16)
            .unwrap_or_else(|_| fail("--key must be 64 hex characters"));
    }
    key
}

enum State {
    WaitingForDesktop,
    AwaitingReply(Box<Initiator>),
    AwaitingSnapshot(Session),
}

fn main() {
    let mut payload = None;
    let mut key = None;
    let mut phone_id = None;
    let mut pair = false;
    let mut timeout_ms = 30_000u64;
    let mut hold_ms = 0u64;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        let mut value = || {
            args.next()
                .unwrap_or_else(|| fail(&format!("{arg} needs a value")))
        };
        match arg.as_str() {
            "--payload" => payload = Some(value()),
            "--key" => key = Some(value()),
            "--phone-id" => phone_id = Some(value()),
            "--pair" => pair = true,
            "--timeout-ms" => {
                timeout_ms = value()
                    .parse()
                    .unwrap_or_else(|_| fail("--timeout-ms must be a number"))
            }
            "--hold-ms" => {
                hold_ms = value()
                    .parse()
                    .unwrap_or_else(|_| fail("--hold-ms must be a number"))
            }
            other => fail(&format!("unknown argument {other}")),
        }
    }
    let payload = PairingPayload::decode(&payload.unwrap_or_else(|| fail("--payload is required")))
        .unwrap_or_else(|_| fail("the payload does not decode"));
    let keypair =
        StaticKeypair::from_private(hex_key(&key.unwrap_or_else(|| fail("--key is required"))));
    let phone_id = phone_id.unwrap_or_else(|| fail("--phone-id is required"));
    let secret = pair.then_some(payload.secret);

    let url = format!(
        "{}/v1/rooms/{}/phone/{}",
        payload.relay_url.trim_end_matches('/'),
        payload.room_id,
        phone_id
    );
    let (mut socket, _) =
        tungstenite::connect(url.as_str()).unwrap_or_else(|e| fail(&format!("connect: {e}")));
    if let MaybeTlsStream::Plain(stream) = socket.get_mut() {
        let stream: &TcpStream = stream;
        stream
            .set_read_timeout(Some(Duration::from_millis(200)))
            .unwrap_or_else(|e| fail(&format!("socket: {e}")));
    }

    let deadline = Instant::now() + Duration::from_millis(timeout_ms);
    let mut next_ping = Instant::now();
    let mut state = State::WaitingForDesktop;
    loop {
        if Instant::now() > deadline {
            fail("timeout");
        }
        if Instant::now() >= next_ping {
            socket
                .send(Frame::text("ping"))
                .unwrap_or_else(|e| fail(&format!("send: {e}")));
            next_ping = Instant::now() + Duration::from_secs(5);
        }
        let frame = match socket.read() {
            Ok(frame) => frame,
            Err(WsError::Io(e))
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                ) =>
            {
                continue;
            }
            Err(e) => fail(&format!("read: {e}")),
        };
        match frame {
            Frame::Text(text) => {
                let Ok(value) = serde_json::from_str::<serde_json::Value>(text.as_str()) else {
                    continue;
                };
                if value["type"] != "presence" {
                    continue;
                }
                if value["desktop"] == "online" {
                    if matches!(state, State::WaitingForDesktop) {
                        let (initiator, first) = initiate(
                            &keypair,
                            &payload.desktop_key,
                            SUPPORTED_VERSIONS,
                            secret.as_ref(),
                            seed(),
                        )
                        .unwrap_or_else(|_| fail("handshake could not start"));
                        socket
                            .send(Frame::binary(first))
                            .unwrap_or_else(|e| fail(&format!("send: {e}")));
                        state = State::AwaitingReply(Box::new(initiator));
                    }
                } else {
                    state = State::WaitingForDesktop;
                }
            }
            Frame::Binary(bytes) => match std::mem::replace(&mut state, State::WaitingForDesktop) {
                State::AwaitingReply(initiator) => {
                    let mut session = initiator
                        .finish(&bytes)
                        .unwrap_or_else(|e| fail(&format!("handshake: {e:?}")));
                    let subscribe = session
                        .encrypt(&Message::Subscribe { thread: None })
                        .unwrap_or_else(|e| fail(&format!("encrypt: {e:?}")));
                    socket
                        .send(Frame::binary(subscribe))
                        .unwrap_or_else(|e| fail(&format!("send: {e}")));
                    state = State::AwaitingSnapshot(session);
                }
                State::AwaitingSnapshot(mut session) => {
                    match session.decrypt(&bytes) {
                        Ok(snapshot @ Message::StateSnapshot(_)) => {
                            println!(
                                "PHONE_OK {}",
                                serde_json::to_string(&snapshot).expect("a message serializes")
                            );
                            std::io::Write::flush(&mut std::io::stdout()).ok();
                            hold_open(&mut socket, hold_ms);
                            return;
                        }
                        Ok(_) => {}
                        Err(e) => fail(&format!("decrypt: {e:?}")),
                    }
                    state = State::AwaitingSnapshot(session);
                }
                State::WaitingForDesktop => {}
            },
            Frame::Close(frame) => fail(&format!("relay closed the socket: {frame:?}")),
            _ => {}
        }
    }
}

/// Keeps the socket open, pinging, so a test can look at the desktop meanwhile.
fn hold_open(socket: &mut tungstenite::WebSocket<MaybeTlsStream<TcpStream>>, hold_ms: u64) {
    let end = Instant::now() + Duration::from_millis(hold_ms);
    let mut next_ping = Instant::now();
    while Instant::now() < end {
        if Instant::now() >= next_ping {
            if socket.send(Frame::text("ping")).is_err() {
                return;
            }
            next_ping = Instant::now() + Duration::from_secs(2);
        }
        if matches!(socket.read(), Err(e) if !matches!(e, WsError::Io(_))) {
            return;
        }
    }
}
