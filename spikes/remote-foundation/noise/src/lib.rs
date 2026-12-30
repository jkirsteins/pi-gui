#![allow(missing_docs, reason = "spike code that the app does not ship")]

use futures_util::{SinkExt, StreamExt};
use snow::{Builder, HandshakeState};
use tokio::net::TcpStream;
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream, connect_async, tungstenite::Message};

pub const NOISE_PARAMS: &str = "Noise_XX_25519_ChaChaPoly_BLAKE2s";

pub type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;
pub type Error = Box<dyn std::error::Error + Send + Sync>;

/// Joins `room` of the relay at `base` (ws:// or wss://) with role "a" or "b".
///
/// # Errors
///
/// Fails when the WebSocket connection cannot be made.
pub async fn connect(base: &str, room: &str, role: &str) -> Result<Ws, Error> {
    let url = format!("{}/room/{room}?role={role}", base.trim_end_matches('/'));
    let (ws, _) = connect_async(url).await?;
    Ok(ws)
}

fn handshake_state(initiator: bool) -> Result<(HandshakeState, Vec<u8>), Error> {
    let builder = Builder::new(NOISE_PARAMS.parse()?);
    let keypair = builder.generate_keypair()?;
    let builder = builder.local_private_key(&keypair.private)?;
    let state = if initiator {
        builder.build_initiator()?
    } else {
        builder.build_responder()?
    };
    Ok((state, keypair.public))
}

/// What one peer saw: the decrypted message, the handshake frame sizes and the static keys.
pub struct Side {
    pub received: String,
    pub handshake_lengths: Vec<usize>,
    pub local_static: Vec<u8>,
    pub remote_static: Option<Vec<u8>>,
}

async fn send(ws: &mut Ws, bytes: Vec<u8>) -> Result<(), Error> {
    ws.send(Message::Binary(bytes.into())).await?;
    Ok(())
}

/// Next binary frame. Text frames (relay presence notices) are an error during the exchange.
async fn recv(ws: &mut Ws) -> Result<Vec<u8>, Error> {
    loop {
        match ws.next().await.ok_or("relay closed the connection")?? {
            Message::Binary(bytes) => return Ok(bytes.to_vec()),
            Message::Text(text) => return Err(format!("unexpected text frame: {text}").into()),
            _ => {}
        }
    }
}

/// Runs the initiator side: handshake, sends "ping", returns the decrypted reply.
///
/// # Errors
///
/// Fails when the handshake or the WebSocket fails.
pub async fn initiator(mut ws: Ws) -> Result<Side, Error> {
    let (mut hs, local_static) = handshake_state(true)?;
    let mut buf = vec![0u8; 65535];
    let first = hs.write_message(&[], &mut buf)?;
    send(&mut ws, buf[..first].to_vec()).await?;
    let reply = recv(&mut ws).await?;
    hs.read_message(&reply, &mut buf)?;
    let third = hs.write_message(&[], &mut buf)?;
    send(&mut ws, buf[..third].to_vec()).await?;
    let remote_static = hs.get_remote_static().map(<[u8]>::to_vec);
    let mut transport = hs.into_transport_mode()?;

    let n = transport.write_message(b"ping", &mut buf)?;
    send(&mut ws, buf[..n].to_vec()).await?;
    let frame = recv(&mut ws).await?;
    let n = transport.read_message(&frame, &mut buf)?;
    Ok(Side {
        received: String::from_utf8(buf[..n].to_vec())?,
        handshake_lengths: vec![first, reply.len(), third],
        local_static,
        remote_static,
    })
}

/// Runs the responder side: handshake, decrypts "ping", answers "pong", returns what it decrypted.
///
/// # Errors
///
/// Fails when the handshake or the WebSocket fails.
pub async fn responder(mut ws: Ws) -> Result<Side, Error> {
    let (mut hs, local_static) = handshake_state(false)?;
    let mut buf = vec![0u8; 65535];
    let first = recv(&mut ws).await?;
    hs.read_message(&first, &mut buf)?;
    let second = hs.write_message(&[], &mut buf)?;
    send(&mut ws, buf[..second].to_vec()).await?;
    let last = recv(&mut ws).await?;
    hs.read_message(&last, &mut buf)?;
    let remote_static = hs.get_remote_static().map(<[u8]>::to_vec);
    let mut transport = hs.into_transport_mode()?;

    let frame = recv(&mut ws).await?;
    let n = transport.read_message(&frame, &mut buf)?;
    let received = String::from_utf8(buf[..n].to_vec())?;
    let n = transport.write_message(b"pong", &mut buf)?;
    send(&mut ws, buf[..n].to_vec()).await?;
    Ok(Side {
        received,
        handshake_lengths: vec![first.len(), second, last.len()],
        local_static,
        remote_static,
    })
}
