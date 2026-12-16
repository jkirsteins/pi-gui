//! Tests for the pairing payload.

use pi_remote_protocol::{PairingPayload, PairingSecret, PublicKey};
use qrcode::{EcLevel, QrCode, Version};

fn qr_version(text: &str) -> i16 {
    match QrCode::with_error_correction_level(text.as_bytes(), EcLevel::M)
        .expect("the text fits in a QR code")
        .version()
    {
        Version::Normal(v) => v,
        Version::Micro(_) => 0,
    }
}

#[test]
fn pairing_payload_round_trips_and_fits_in_a_qr_code() {
    let typical = PairingPayload {
        relay_url: "wss://pi-relay.kirsteins.me".into(),
        room_id: "a".repeat(43),
        desktop_key: PublicKey([7; 32]),
        secret: PairingSecret([9; 16]),
    };
    let largest = PairingPayload {
        relay_url: format!("wss://{}", "h".repeat(194)),
        room_id: "R-_".repeat(21) + "z",
        desktop_key: PublicKey([0xAB; 32]),
        secret: PairingSecret([0xCD; 16]),
    };
    assert_eq!(largest.relay_url.len(), 200);
    assert_eq!(largest.room_id.len(), 64);

    for (payload, max_version) in [(typical, 8), (largest, 14)] {
        let text = payload.encode().expect("payload encodes");
        assert!(text.starts_with("PIR:"));
        assert!(
            text.chars()
                .all(|c| "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:".contains(c)),
            "{text}"
        );
        assert_eq!(PairingPayload::decode(&text), Ok(payload));
        let version = qr_version(&text);
        assert!(version <= max_version, "QR version {version} for {text}");
    }
}
