use futures_util::{SinkExt, StreamExt};
use snow::{Builder, HandshakeState};
use tokio::net::TcpStream;
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream, connect_async, tungstenite::Message};

pub const NOISE_PARAMS: &str = "Noise_XX_25519_ChaChaPoly_BLAKE2s";

pub type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;
pub type Error = Box<dyn std::error::Error + Send + Sync>;

/// Joins `room` of the relay at `base` (ws:// or wss://) with role "a" or "b".
pub async fn connect(base: &str, room: &str, role: &str) -> Result<Ws, Error> {
    let url = format!("{}/room/{room}?role={role}", base.trim_end_matches('/'));
    let (ws, _) = connect_async(url).await?;
    Ok(ws)
}

fn handshake_state(initiator: bool) -> Result<HandshakeState, Error> {
    let builder = Builder::new(NOISE_PARAMS.parse()?);
    let keypair = builder.generate_keypair()?;
    let builder = builder.local_private_key(&keypair.private)?;
    Ok(if initiator {
        builder.build_initiator()?
    } else {
        builder.build_responder()?
    })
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
pub async fn initiator(mut ws: Ws) -> Result<String, Error> {
    let mut hs = handshake_state(true)?;
    let mut buf = vec![0u8; 65535];
    let n = hs.write_message(&[], &mut buf)?;
    send(&mut ws, buf[..n].to_vec()).await?;
    let reply = recv(&mut ws).await?;
    hs.read_message(&reply, &mut buf)?;
    let n = hs.write_message(&[], &mut buf)?;
    send(&mut ws, buf[..n].to_vec()).await?;
    let mut transport = hs.into_transport_mode()?;

    let n = transport.write_message(b"ping", &mut buf)?;
    send(&mut ws, buf[..n].to_vec()).await?;
    let frame = recv(&mut ws).await?;
    let n = transport.read_message(&frame, &mut buf)?;
    Ok(String::from_utf8(buf[..n].to_vec())?)
}

/// Runs the responder side: handshake, decrypts "ping", answers "pong", returns what it decrypted.
pub async fn responder(mut ws: Ws) -> Result<String, Error> {
    let mut hs = handshake_state(false)?;
    let mut buf = vec![0u8; 65535];
    let first = recv(&mut ws).await?;
    hs.read_message(&first, &mut buf)?;
    let n = hs.write_message(&[], &mut buf)?;
    send(&mut ws, buf[..n].to_vec()).await?;
    let last = recv(&mut ws).await?;
    hs.read_message(&last, &mut buf)?;
    let mut transport = hs.into_transport_mode()?;

    let frame = recv(&mut ws).await?;
    let n = transport.read_message(&frame, &mut buf)?;
    let received = String::from_utf8(buf[..n].to_vec())?;
    let n = transport.write_message(b"pong", &mut buf)?;
    send(&mut ws, buf[..n].to_vec()).await?;
    Ok(received)
}
