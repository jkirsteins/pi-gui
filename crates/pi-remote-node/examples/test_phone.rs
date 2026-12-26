//! A test phone for the desktop bridge. It pairs or reconnects through a relay over plain `ws://`,
//! sends `subscribe` and waits for an encrypted `state_snapshot`.
//!
//! `test_phone --payload <PIR:...> --key <64 hex chars> [--pair] [--timeout-ms <ms>] [--hold-ms <ms>] [--interactive] [--name <text>] [--unpair]`
//!
//! The relay id is derived from the payload's secret (`PairingSecret::phone_id`). On the relay's challenge the phone sends
//! the development proof with that id as its key: `attest` with `--pair`, else `assert`. Only a relay in development mode accepts it.
//! `--unpair` sends the relay the text `{"type":"unpair"}` on the first `presence` (online or offline) and does no handshake;
//! the relay then closes the phone with `4410 dropped`.
//! `--name` sends the phone's name in the handshake. Each `desktop online` starts a new handshake,
//! in any state, and after it the phone subscribes again (or prints `PHONE_READY` again).
//! A refused handshake prints `PHONE_FAIL handshake: Refused` and exits 1. A relay close prints
//! `PHONE_FAIL relay closed <code> <reason>` (for example `4410 dropped`) and exits 1.
//!
//! With `--interactive` it does not subscribe by itself. It prints `PHONE_READY` once the session
//! is open, sends each stdin line (the JSON of one message), prints `PHONE_MSG <json>` for each
//! message it decrypts, and ends when stdin closes or the timeout passes.

use pi_remote_protocol::{
    Initiator, Message, PairingPayload, SUPPORTED_VERSIONS, Session, StaticKeypair,
    initiate_with_name,
};
use std::io::{BufRead, Read, Write};
use std::net::TcpStream;
use std::sync::mpsc::{Receiver, TryRecvError, channel};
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
    Interactive(Session),
}

#[allow(
    clippy::too_many_lines,
    reason = "one command line tool, read top to bottom"
)]
fn main() {
    let mut payload = None;
    let mut key = None;
    let mut pair = false;
    let mut timeout_ms = 30_000u64;
    let mut hold_ms = 0u64;
    let mut interactive = false;
    let mut name = None;
    let mut unpair = false;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        let mut value = || {
            args.next()
                .unwrap_or_else(|| fail(&format!("{arg} needs a value")))
        };
        match arg.as_str() {
            "--payload" => payload = Some(value()),
            "--key" => key = Some(value()),
            "--pair" => pair = true,
            "--name" => name = Some(value()),
            "--interactive" => interactive = true,
            "--unpair" => unpair = true,
            "--timeout-ms" => {
                timeout_ms = value()
                    .parse()
                    .unwrap_or_else(|_| fail("--timeout-ms must be a number"));
            }
            "--hold-ms" => {
                hold_ms = value()
                    .parse()
                    .unwrap_or_else(|_| fail("--hold-ms must be a number"));
            }
            other => fail(&format!("unknown argument {other}")),
        }
    }
    let payload = PairingPayload::decode(&payload.unwrap_or_else(|| fail("--payload is required")))
        .unwrap_or_else(|_| fail("the payload does not decode"));
    let keypair =
        StaticKeypair::from_private(hex_key(&key.unwrap_or_else(|| fail("--key is required"))));
    let phone_id = payload.secret.phone_id();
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
    let lines = interactive.then(stdin_lines);
    loop {
        if Instant::now() > deadline {
            fail("timeout");
        }
        if let (Some(lines), State::Interactive(session)) = (&lines, &mut state) {
            loop {
                match lines.try_recv() {
                    Ok(line) => {
                        let message = serde_json::from_str::<Message>(&line)
                            .unwrap_or_else(|e| fail(&format!("stdin: {e}")));
                        let frame = session
                            .encrypt(&message)
                            .unwrap_or_else(|e| fail(&format!("encrypt: {e:?}")));
                        socket
                            .send(Frame::binary(frame))
                            .unwrap_or_else(|e| fail(&format!("send: {e}")));
                    }
                    Err(TryRecvError::Empty) => break,
                    Err(TryRecvError::Disconnected) => return,
                }
            }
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
                if value["type"] == "challenge" {
                    let kind = if pair { "attest" } else { "assert" };
                    let proof = format!(r#"{{"type":"{kind}","key":"{phone_id}","dev":true}}"#);
                    socket
                        .send(Frame::text(proof))
                        .unwrap_or_else(|e| fail(&format!("send: {e}")));
                    continue;
                }
                if value["type"] != "presence" {
                    continue;
                }
                if unpair {
                    socket
                        .send(Frame::text(r#"{"type":"unpair"}"#))
                        .unwrap_or_else(|e| fail(&format!("send: {e}")));
                    continue;
                }
                if value["desktop"] == "online" {
                    let (initiator, first) = initiate_with_name(
                        &keypair,
                        &payload.desktop_key,
                        SUPPORTED_VERSIONS,
                        secret.as_ref(),
                        name.as_deref(),
                        seed(),
                    )
                    .unwrap_or_else(|_| fail("handshake could not start"));
                    socket
                        .send(Frame::binary(first))
                        .unwrap_or_else(|e| fail(&format!("send: {e}")));
                    state = State::AwaitingReply(Box::new(initiator));
                } else {
                    state = State::WaitingForDesktop;
                }
            }
            Frame::Binary(bytes) => match std::mem::replace(&mut state, State::WaitingForDesktop) {
                State::AwaitingReply(initiator) => {
                    let mut session = initiator
                        .finish(&bytes)
                        .unwrap_or_else(|e| fail(&format!("handshake: {e:?}")));
                    if interactive {
                        println!("PHONE_READY");
                        std::io::stdout().flush().ok();
                        state = State::Interactive(session);
                        continue;
                    }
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
                State::Interactive(mut session) => {
                    match session.decrypt(&bytes) {
                        Ok(message) => {
                            println!(
                                "PHONE_MSG {}",
                                serde_json::to_string(&message).expect("a message serializes")
                            );
                            std::io::stdout().flush().ok();
                        }
                        Err(e) => fail(&format!("decrypt: {e:?}")),
                    }
                    state = State::Interactive(session);
                }
                State::WaitingForDesktop => {}
            },
            Frame::Close(Some(frame)) => fail(&format!(
                "relay closed {} {}",
                u16::from(frame.code),
                frame.reason
            )),
            Frame::Close(None) => fail("relay closed"),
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

/// Reads stdin on its own thread; the channel closes when stdin does.
fn stdin_lines() -> Receiver<String> {
    let (sender, receiver) = channel();
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines().map_while(Result::ok) {
            if !line.trim().is_empty() && sender.send(line).is_err() {
                return;
            }
        }
    });
    receiver
}
