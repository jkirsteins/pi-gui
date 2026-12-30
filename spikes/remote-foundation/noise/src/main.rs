#![allow(missing_docs, reason = "spike code that the app does not ship")]

use std::time::Duration;

use pi_remote_noise_spike::{Error, connect, initiator, responder};

async fn run(base: &str) -> Result<String, Error> {
    let room = format!("noise-{}", std::process::id());
    // The responder joins first, so the relay has a recipient for the initiator's first frame.
    let responder_ws = connect(base, &room, "b").await?;
    let initiator_ws = connect(base, &room, "a").await?;
    let (responder_side, initiator_side) =
        tokio::try_join!(responder(responder_ws), initiator(initiator_ws))?;
    if initiator_side.handshake_lengths != responder_side.handshake_lengths {
        return Err(format!(
            "handshake frames differ: {:?} vs {:?}",
            initiator_side.handshake_lengths, responder_side.handshake_lengths
        )
        .into());
    }
    if initiator_side.remote_static.as_deref() != Some(responder_side.local_static.as_slice())
        || responder_side.remote_static.as_deref() != Some(initiator_side.local_static.as_slice())
    {
        return Err("static keys were not exchanged".into());
    }
    let handshake = initiator_side
        .handshake_lengths
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(",");
    Ok(format!(
        "NOISE_OK initiator={} responder={} handshake={handshake} static-keys=exchanged",
        initiator_side.received, responder_side.received
    ))
}

#[tokio::main]
async fn main() {
    let Some(base) = std::env::args().nth(1) else {
        eprintln!("usage: pi-remote-noise-spike <relay base url>");
        std::process::exit(2);
    };
    match tokio::time::timeout(Duration::from_secs(20), run(&base)).await {
        Ok(Ok(line)) => println!("{line}"),
        Ok(Err(error)) => {
            eprintln!("NOISE_FAILED {error}");
            std::process::exit(1);
        }
        Err(_) => {
            eprintln!("NOISE_FAILED timed out after 20 seconds");
            std::process::exit(1);
        }
    }
}
