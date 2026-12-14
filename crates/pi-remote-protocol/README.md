# pi-remote-protocol

The end-to-end encrypted channel between the pi-gui desktop and a paired phone. The relay in between only forwards opaque binary frames. This crate is sans-IO: it does no networking, no file or keychain access, reads no clock and has no randomness of its own. The caller passes in bytes, the time and random seeds, and gets bytes and results back.

## Protocol

Two peers pair once with a QR code, then talk through Noise-encrypted JSON frames. The sections below describe each part.

### What the caller passes in

- A fresh random 32-byte seed for every handshake (`initiate` and `respond`). Never reuse a seed: it would reuse the ephemeral key and weaken the handshake. The crate cannot detect this.
- The 32 private-key bytes of a static key pair (`StaticKeypair::from_private`). The same call makes a new key (from random bytes) and restores a stored one.
- A 16-byte random pairing secret (`PairingSecret`) and its expiry.
- The current time as Unix time in milliseconds (`u64`).

### Pairing payload

The desktop shows a pairing payload in a QR code: relay URL (1 to 200 bytes), room id (1 to 64 characters from `A-Z a-z 0-9 - _`), the desktop public key (32 bytes) and the pairing secret (16 bytes). The room id is an opaque string chosen by the desktop. The text form is `PIR:` plus unpadded RFC 4648 base32 of this layout: format byte `1`, key, secret, room id length (1 byte), room id, relay URL length (1 byte), relay URL. Nothing may follow. Every character is in the QR alphanumeric set. The payload has no expiry; the desktop keeps the expiry of the secret in its device registry.

### Handshake

The pattern is `Noise_IK_25519_ChaChaPoly_BLAKE2s` with the prologue `pi-remote-protocol`. The phone is the initiator and the desktop is the responder. The phone knows the desktop key from the QR code. There are two messages, one round trip. Each is one binary WebSocket message.

- The first message (phone to desktop) has the JSON of `Hello { versions, pairing_secret }` as its payload. The secret is unpadded base64url and is only present when pairing.
- The reply (desktop to phone) has the JSON of `HelloReply`: `accepted { version }`, `incompatible { versions }` or `refused`.

`Hello` and `HelloReply` keep their fields in every version, because a peer must decode them before the version is agreed. They may only gain optional fields.

The desktop checks in this order and stops at the first failure:

1. The first message decrypts and decodes as `Hello`. If not, there is no reply and the registry is unchanged.
2. The version ranges overlap. If not, it replies `incompatible` and no secret is used up.
3. The phone key is not revoked. If it is, it replies `refused`.
4. If a secret is present, it must be outstanding and not expired. It is then used up and the phone key becomes known. Otherwise it replies `refused`.
5. If no secret is present, the phone key must be known. Otherwise it replies `refused`.

A refused phone learns nothing beyond "refused". The same handshake serves pairing and reconnect; a reconnect has no secret.

The first message can be replayed. A copy of a phone's earlier reconnect message is accepted again, and `respond` returns `Accepted` with a session. That session is useless to the attacker: only the real phone holds the ephemeral private key, so nobody else can read the reply or send a valid frame. A replayed pairing message is refused, because its secret is already used up. So `Accepted` does not prove that the phone is there now. The desktop has that proof only when the first frame from the phone decrypts with `Session::decrypt`. Treat the phone as connected only from that point.

### Version negotiation

The phone sends its range. The desktop replies with the highest version both support, and both sessions report it with `Session::version()`. When the ranges do not overlap, both sides get an incompatible-version result that names both ranges. This crate supports version 1 only (`SUPPORTED_VERSIONS`).

### Frames

After the handshake, each binary message is exactly one Noise transport message with no extra header. The nonce counts up by one per message, so a changed, replayed, early or foreign frame fails authentication. The first refused frame closes the session, and a closed session refuses everything. The caller reconnects. A frame that decrypts but is not a valid `Message` is refused too.

The largest plaintext is 65519 bytes. `encrypt` returns `TooLarge` for a longer message and leaves the session open.

### Envelope

Every handshake payload and message is JSON. Enums are adjacently tagged, for example `{"type":"command","content":{"id":"c1"}}`, with snake_case names. The messages are presence, state snapshot, state change, command, command result and push registration. They are defined once in `src/envelope.rs`. The generated types are committed in `generated/`: `pi-remote-protocol.ts` for the desktop and `PiRemoteProtocol.swift` for Swift code that reads envelope JSON. A test fails when they are stale. To regenerate them:

```
PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated
```

How the envelope grows:

- Decoders ignore unknown fields.
- A new field on an existing variant is optional or has a default.
- A new variant comes only with a new protocol version. A sender checks `Session::version()` before it sends one.

### Device registry

`DeviceRegistry` holds known device keys, revoked device keys and outstanding pairing secrets with their expiry. It serializes to JSON, so the desktop can store it. A revoked key is refused even with a valid secret; a phone that pairs again after a revoke needs a new key pair.

## Threat model

The relay is untrusted. It may be run by anyone and may be hacked. An attacker on the network or at the relay can read, drop, delay, replay, reorder and change bytes, and can open its own connections. The channel must keep message content secret and must not let such an attacker act as either peer.

Limits:

- The first handshake message has no forward secrecy against a later theft of the desktop private key. It holds only the version range and, once, the pairing secret, which is used up at once. Transport messages have forward secrecy from the ephemeral keys.
- Someone who sees the QR code before the user scans it can pair first. The secret is single use with a short expiry, and the desktop should confirm each new device.
- A stolen phone key works until the desktop revokes it.
- One refused frame ends the session, so a faulty relay costs a reconnect.

### What the relay can see

- IP addresses and connection times.
- The room id and which side each socket is.
- Frame sizes and timing.
- The cleartext ephemeral key of each handshake.
- It can drop, delay, replay or reorder frames.
- It can replay a phone's first handshake message. The desktop then opens a session that nobody can use (see Handshake).

### What the relay cannot see

- Any message content.
- The pairing secret and the version ranges.
- The static key of the phone.
- It cannot forge or change any frame, or replay or reorder a transport frame, without the receiver refusing it. It cannot impersonate either side.
