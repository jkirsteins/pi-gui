# Design

## Context

See proposal.md for why. The decisions of epic TASK-360 are recorded in `docs/remote-architecture.md`. The ones that shape this design:

- The relay forwards opaque binary frames between one desktop and its phones. Rooms, presence notices from the relay and routing between several phones are the relay's job (TASK-360.3). This crate encrypts and frames one peer-to-peer channel per connection.
- The phone's Crux core (TASK-360.7) routes every effect through Crux and tests with fixed time and randomness. The desktop wraps the crate in a napi-rs addon (TASK-360.4). So the crate is sans-IO.
- The foundation spike `spikes/remote-foundation/noise/` proved a Noise XX handshake with snow 0.10.3 through the relay.

## Goals / Non-Goals

Goals: the scenarios in `specs/remote-protocol/spec.md`, with an API that the napi addon and the Crux core can call without any I/O inside the crate.

Non-goals:

- No networking, async runtime, file, keychain or clock access, and no OS randomness inside the crate.
- No persistence of keys or of the registry. The registry serializes to JSON; the desktop stores it (TASK-360.4).
- No approval UI and no "desktop confirms each new device" step. The crate reports that a device paired; TASK-360.6 builds the confirmation on that.
- No splitting of large messages over several frames. A message whose JSON is over 65519 bytes is refused with a too-large error. Limits for large threads belong to TASK-360.13.
- No written compatibility policy across releases (TASK-360.13). This design only makes growth possible.
- No room id derivation (see Decision 6).

## Decisions

### 1. Noise pattern: `Noise_IK_25519_ChaChaPoly_BLAKE2s`, with the pairing secret inside the first message

The phone always knows the desktop's static public key, from the QR code. IK fits that: the phone is the initiator, the desktop is the responder, and the handshake has two messages (one round trip). The first message carries the phone's static key encrypted to the desktop, so only the desktop learns which phone connects. The prologue is the bytes `pi-remote-protocol`.

The one-time pairing secret travels inside the payload of the first message, which IK encrypts with keys from `es` and `ss`. Only the holder of the desktop's private key can read it. The desktop checks it against the registry. The same pattern serves pairing and reconnect: a reconnect simply has no secret. So the desktop never has to guess the pattern before it reads the first message.

Alternatives:

- `IKpsk2` with the secret as the PSK for pairing, plus `IK` for reconnect. A wrong secret then fails as a decryption error. But the desktop must know which pattern and which PSK to use before it reads the first message, so the phone would have to send a pairing id or a pattern flag in the clear. It gives no extra security here, because both static keys are already authenticated and the desktop checks the secret before it accepts. Rejected as more moving parts.
- `XX` (as in the foundation spike). Three messages, and the phone would not use the desktop key it already has from the QR code until the end. Rejected.

### 2. Sans-IO: randomness and time come from the caller

- snow is built with `default-features = false` and the features `std`, `default-resolver`, `use-chacha20poly1305`, `use-blake2` and `use-curve25519`. This leaves out `use-getrandom`, so snow's default resolver has no random source at all, and `getrandom` is not in the dependency tree.
- Every handshake takes a 32-byte seed from the caller. The crate passes snow a `CryptoResolver` whose random source is `rand_chacha::ChaCha20Rng::from_seed(seed)`. DH, cipher and hash come from snow's `DefaultResolver`. The caller must pass a fresh random seed for each handshake; the README says so.
- A static key pair is made from 32 private-key bytes the caller passes in. The same function makes a new key (from random bytes) and restores a stored one.
- A pairing secret is 16 bytes the caller passes in. Expiry and "now" are Unix time in milliseconds (`u64`) passed in by the caller.

### 3. Handshake messages and version negotiation

- The first message's payload is the JSON of `Hello { versions: VersionRange, pairing_secret: Option<String> }`. The secret is unpadded base64url of its 16 bytes.
- The reply's payload is the JSON of `HelloReply`: `Accepted { version }`, `Incompatible { versions }` (the desktop's range) or `Refused`.
- The desktop checks in this order and stops at the first failure:
  1. The first message decrypts and its payload decodes as `Hello`. If not: handshake failure, no reply, no registry change.
  2. The two version ranges overlap. If not: reply `Incompatible`, result incompatible-version with both ranges. No secret is used up.
  3. The phone's key is not revoked. If it is: reply `Refused`, result revoked-device.
  4. If a secret is present, it is outstanding and not expired (`now_ms < expires_at_ms`). If so, it is removed from the registry, the phone's key is added to the known keys, and the result says the device paired. If not: reply `Refused`, result invalid-pairing-secret.
  5. If no secret is present, the phone's key is known. If not: reply `Refused`, result unknown-device.
- On success the desktop replies `Accepted { version }` with the highest version in both ranges. The phone checks that this version is inside its own range, and otherwise fails the handshake.
- The desktop's reply is still a Noise message, so only that phone can read even a refusal. A refused phone learns nothing beyond "refused".
- The supported range starts at 1 and ends at 1 (`SUPPORTED_VERSIONS`). The handshake functions take the range as an argument, so tests can use other ranges.
- `Hello` and `HelloReply` keep their existing fields in every future version, because a peer must decode them before the version is agreed. They may only gain optional fields.

### 4. Frames and refusals

- Each binary WebSocket message the caller sends is exactly one Noise message: first the handshake message from the phone, then the reply from the desktop, then transport messages. The crate adds no header. The relay sees only these bytes.
- Transport messages use snow's `TransportState`, whose implicit nonce counts up by one per message. A changed byte, a replayed frame, an early frame and a frame from another session all fail ChaCha20-Poly1305 authentication.
- The first refused frame closes the session, and a closed session refuses everything. The spike showed that snow does not advance the receive nonce on a failed frame, so a later valid frame would decrypt again. The WebSocket under the relay is reliable and ordered, so a refused frame means an attack or a bug. Closing, as TLS does, avoids any question of nonce state. The caller reconnects.
- A frame that decrypts but whose JSON is not a valid `Message` is also refused and closes the session.
- The largest plaintext is 65519 bytes (65535 minus the 16-byte tag). `encrypt` refuses a larger message with a too-large error and leaves the session open.

### 5. Wire encoding: JSON inside Noise

The plaintext of every handshake payload and transport message is JSON from `serde_json`. Enums are adjacently tagged: `{"type": "command", "content": {...}}`, with snake_case variant names.

- Why JSON: the desktop side is TypeScript. The napi addon can hand each message to JavaScript as a JSON value, and the generated TypeScript types describe that JSON exactly. JSON is also easy to read when debugging, and its size cost is small next to the encryption overhead for these messages.
- Why adjacently tagged: typeshare only supports adjacently tagged enums with data.
- Integers are `u16`, `u32` or `bool`, never `u64` or `i64`. typeshare refuses `u64` (spike), because a JavaScript number cannot hold every `u64`. Sequence numbers are `u32`.

How the envelope grows without breaking (the release policy itself is TASK-360.13's):

- Decoders ignore unknown fields: no `deny_unknown_fields` anywhere.
- A new field on an existing variant is an `Option` or has `#[serde(default)]`, so an older peer ignores it and a newer peer reading an older message gets the default.
- A new variant comes only with a new protocol version. A sender checks `Session::version()` before it sends it. An older peer never gets it, because the agreed version is the highest one both support.

### 6. Pairing payload and room id

- Fields: relay URL (1 to 200 bytes of UTF-8), room id (1 to 64 characters from `A-Z a-z 0-9 - _`), desktop public key (32 bytes), pairing secret (16 bytes).
- Binary layout: format byte `1`, key (32), secret (16), room id length (1 byte), room id, relay URL length (1 byte), relay URL. Nothing may follow.
- Text: `PIR:` plus unpadded RFC 4648 base32 (uppercase) of the layout. Every character is in the QR alphanumeric set, which packs 5.5 bits per character instead of 8 for byte mode.
- Decoding refuses a wrong prefix, bad base32, an unknown format byte, wrong lengths, trailing bytes, a relay URL that is not UTF-8 and a room id with other characters.
- The payload has no expiry. The desktop keeps the expiry in its registry, and the phone does not need it.
- **Room id assumption:** the crate treats the room id as an opaque string chosen by the desktop and does not derive it. TASK-360.3 is designing room ownership right now ("only the holder of a room's desktop key can connect as that room's desktop") and has not chosen a scheme yet. It may derive the room id from the Noise key or from a separate signing key. Any such id fits the 64-character limit (for example base64url of a 32-byte hash is 43 characters). The phone does not need to check the room id, because the Noise handshake authenticates the desktop key from the same payload. If TASK-360.3 picks a longer or differently shaped id, only the limit in Decision 6 changes.

### 7. Device registry: one serializable struct

`DeviceRegistry` holds the set of known device keys, the set of revoked device keys and the list of outstanding pairing secrets with their expiry. It derives `Serialize` and `Deserialize`, and keys and secrets serialize as base64url strings. The desktop keeps one in memory and saves its JSON after each change (TASK-360.4). Revoking moves a key from known to revoked. A revoked key is refused even with a valid secret; a phone that pairs again after a revoke must make a new key pair. Expired secrets are dropped whenever the desktop handles a first message.

A trait with an in-memory implementation was considered. A plain struct with a JSON form does the same job with less code, and the desktop is the only user.

### 8. Generated types: typeshare, committed and checked by a test

- The handshake types and the envelope live in one file, `src/envelope.rs`, marked with `#[typeshare]`.
- The test `generated_types_match_the_rust_envelope` in `tests/generated.rs` parses that file with `typeshare-core` 1.13.4 (dev dependency) and generates TypeScript and Swift with `no_version_header: true`. It compares the output with `generated/pi-remote-protocol.ts` and `generated/PiRemoteProtocol.swift`. When the environment variable `PI_REMOTE_UPDATE_GENERATED=1` is set, it writes the files first.
- The TypeScript output is plain `interface` and union types that match the JSON exactly. The desktop uses them for what the napi addon returns.
- The Swift output is plain Swift `Codable` structs and enums that decode the same JSON (spike). It meets backlog acceptance criterion 6, which asks for Swift types generated from the Rust envelope. It serves Swift code in the iOS app that reads envelope JSON outside the Rust core, such as the SwiftUI shell. Inside the Crux core of TASK-360.7, Rust code uses the Rust types directly.
- The generated TypeScript file is excluded from Prettier and ESLint, because it is generated output.

Alternatives:

- `facet_generate` (used by crux_core 0.20). Its TypeScript output is classes with `serialize` and `deserialize` methods that need a serializer runtime library, not plain types for JSON values. Rejected for the desktop side.
- `specta`. Only release candidates of 2.0 exist (2.0.0-rc.29), and its Swift exporter is less mature. Not tried, because typeshare met every need.

### 9. Scenario checks run through one script

This script is tooling for the checks, not a behaviour of the crate. `cargo test -- --exact <name>` exits 0 with "0 passed" when no test has that name (spike), so a renamed test would look like a pass. The new script `scripts/check-cargo-test.mjs <package> <test target> <test name>` puts `~/.cargo/bin` first on `PATH` (as `scripts/check-rust.mjs` does), runs `cargo test --locked -p <package> --test <target> -- --exact <name>`, and exits 0 only when cargo exits 0 and prints `test result: ok. 1 passed;`. Otherwise it prints cargo's output and exits 1. It mirrors `plugins/lifecycle/bin/check.mjs` for Node tests.

## Spikes

All spikes ran on 2026-12-14 on this Mac (macOS 27, Apple silicon, Rust 1.95.0, Swift 6.4, TypeScript 5.9.3) in throwaway folders under `/tmp/pr-spike/`.

### A. IK handshake, deterministic randomness, frame refusal (snow 0.10.3, rand_chacha 0.9)

Result: holds.

- With the snow features above, `cargo tree` shows no `getrandom`.
- A `CryptoResolver` with a seeded `ChaCha20Rng` works with `Builder::with_resolver`. The same seed gives the same key pair, and two handshakes with the same seeds and keys gave byte-identical first messages (131 bytes with a secret, 127 without) and replies (62 bytes with a short payload).
- Pairing: the desktop read the secret from the first message's payload and got the phone's static key from `get_remote_static()` before writing the reply. Reconnect without a secret worked with the same keys.
- Transport overhead is 16 bytes per frame. Plaintext of 65519 bytes is accepted; 65520 gives `Error::Input`.
- Frame 2 before frame 1: `Err(Decrypt)`. Replayed frame 1: `Err(Decrypt)`. One changed byte: `Err(Decrypt)`. A frame from another session: `Err(Decrypt)`. After those failures the correct next frame still decrypted, which is why Decision 4 closes the session on the first refusal.
- A first message made for another desktop key fails at the desktop with `Err(Decrypt)`. A reply from a responder with another key (a full handshake with that responder, its reply fed to the phone that expects the real desktop) fails at the phone.

### B. QR size (qrcode 0.14.1, data-encoding 2.11.1)

Result: holds.

- Typical payload (relay URL `wss://pi-relay.kirsteins.me`, 43-character room id): 198 characters. Version 7 at level L, 8 at M, 10 at Q.
- Largest payload (200-byte relay URL, 64-character room id): 508 characters. Version 12 at L, 14 at M, 17 at Q.
- A readable byte-mode form (`pi-remote:1/<url>/<room>/<key>/<secret>`) of the typical payload is 150 characters and also needs version 8 at M, so it is not smaller in modules. Base32 was kept because it is one opaque token with no separators to escape.
- Assumed level: M (15 percent recovery), the usual choice for a code shown on a screen. The test asserts version 8 or lower for the typical payload and 14 or lower for the largest.

### C. Generated TypeScript and Swift (typeshare 1.0.5, typeshare-core 1.13.4)

Result: holds.

- A test parsed a skeleton `envelope.rs` (the types of Decision 3 and 5) and generated both files. Appending a line to the committed TypeScript file made the test fail ("is stale"); regenerating made it pass.
- `tsc --strict --noEmit` (5.9.3) accepted the TypeScript file.
- `swiftc` (Swift 6.4) compiled the Swift file with a small program that decoded `{"type":"command_result","content":{"id":"c1","ok":true}}`, `{"type":"refused"}` and a `Hello` with an unknown extra field, all as expected.
- A `u64` field made typeshare-core fail with `Unsupported type: "u64"`.
- `cargo clippy --all-targets -- -D warnings` was clean with the `#[typeshare]` attribute.

### D. Cargo exact-test behaviour (cargo 1.95.0)

Result: as described in Decision 9. A missing test name gave `test result: ok. 0 passed` and exit 0; a present one gave `1 passed`.

## Risks / Trade-offs

- [The IK first message has no forward secrecy against a later theft of the desktop's private key] -> It holds only the version range and, once, the pairing secret, which is used up at once. Transport messages have full forward secrecy from the ephemeral keys.
- [Someone who sees the QR code before the user scans it can pair first] -> The secret is single use with a short expiry set by the desktop, and TASK-360.6 has the desktop confirm each new device.
- [A stolen phone key works until revoked] -> Revocation is in the registry; the UI for it is TASK-360.6.
- [One refused frame ends the session, so a relay bug costs a reconnect] -> Accepted. Reconnect is one round trip.
- [Messages over 65519 bytes of JSON cannot be sent yet] -> `encrypt` returns a distinct too-large error. Large threads are TASK-360.13.
- [The room id format may need to change once TASK-360.3 decides] -> It is opaque to the crate; only its length limit and character set would change, and the payload has a format byte.
- [typeshare output can change with a new typeshare-core version] -> The version is pinned with `=`, and the test shows any change as a stale file.
- [A caller reuses a handshake seed] -> Reusing a seed reuses the ephemeral key, which weakens the handshake. The README tells callers to pass fresh random bytes every time. The crate cannot detect it.

## Migration Plan

None. The crate is a placeholder today, and nothing depends on `PROTOCOL_VERSION`.

## Review bar

What the checks prove:

- That the crate's own supported range is 1 to 1 and two peers using it agree on version 1.
- Pairing with a secret, reconnect without one, the registry's refusals (used, expired, unknown device, revoked device), the version agreement and the incompatible-version result with both ranges, all on both sides, through the crate's public API, with fixed seeds and times.
- That the same inputs give byte-identical handshake frames, so no hidden randomness is used.
- That tampered, replayed, reordered and wrongly keyed frames and handshake messages are refused, that no message is returned for them, and that a session closes after the first refusal.
- That the registry's JSON form keeps a used secret used.
- That the pairing payload text round-trips and fits the stated QR versions at level M.
- That the committed TypeScript and Swift files are exactly what typeshare makes from the Rust envelope now.
- That the README has the protocol and threat model sections.

What they leave out (accepted risks):

- The generated TypeScript and Swift files are not compiled by any check. The spike compiled them once; TASK-360.4 and TASK-360.7 compile them when they first use them.
- The README's content is checked for its headings only, not for being correct or complete.
- No check runs the crate over the real relay or across the napi or Crux boundaries. The foundation spike showed Noise frames pass through the relay; TASK-360.4 and TASK-360.7 cover the boundaries.
- The cryptographic strength of Noise IK and of snow is taken as given, not tested.
- Decoding of malformed pairing payload text is implemented but has no scenario of its own.
- `scripts/check-cargo-test.mjs` is check tooling and has no scenario of its own. Task 2.3 runs it once against a missing test name to show it fails.

## Review fix round 1

Decisions for the five BLOCKING findings of the first review. The tasks are in tasks.md, section "Review fix round 1". All five findings were reproduced first, in a scratch copy of the PR head under `/tmp/pr-review1/`.

- **Low-order and twin keys (findings 1 and 2).**
  - snow 0.10.3 does not check X25519 inputs. curve25519-dalek 5.1.0 ignores bit 255 and does not reduce mod p. In the scratch copy, a forged first message with the all-zero static key paired with a valid secret. Afterwards a second party without the secret reconnected as that key.
  - Twins of a revoked key also paired again with a new secret. Two twins were tried: the key with bit 255 set, and the key plus the order-2 point. The second twin is a canonical encoding, so a canonical check alone is not enough.
  - The fix checks every remote key at one place, the `Dh` that snow uses. It accepts only the canonical encoding of a point in the prime-order subgroup, and returns snow's `Dh` error for any other key.
  - Every key an honest snow peer sends is clamped scalar times the base point, so it passes. Each identity then has exactly one accepted encoding, and no low-order key gets through.
  - `initiate` now returns a `Result`, so a bad desktop key from a payload or from storage gives `InitiatorError::Handshake` instead of a panic.
  - New dependency: `curve25519-dalek` 5.1, already in the tree through snow, with no default features. getrandom stays out of the tree.
- **Duplicate secrets (finding 3).** `take_pairing` removes every entry with the secret. This keeps a secret single use whether it was added twice or loaded twice from JSON.
- **Replay of the first IK message (finding 4).**
  - Noise IK gives no replay protection for the first message. A replayed reconnect message gets `Accepted`, but the session is useless without the phone's ephemeral key.
  - The fix is documentation. The README limits the replay claim to transport frames. It says the desktop has proof that the phone is there only after the first frame from the phone decrypts.
  - A protocol change, such as a third message or a challenge, was not chosen. The proof already arrives with the phone's first frame, and TASK-360.4 can wait for that frame before it shows the phone as connected.
- **README check (finding 5).** The check ignores lines inside fenced code and fails on an unclosed fence.

Contract: no scenario text and no `Verified by` command changes. The new tests are regression tests that `pnpm check:rust` runs. They are outside the review bar.

## Review fix round 2

- **Finding (rule 3):** the round-1 README check knew only backtick fences. A tilde fence, which is valid CommonMark, hid the threat model sections and the check still passed. Reproduced at 9c63d9ab.
- **Decision:** the test reads the README with `pulldown-cmark` 0.13, a dev dependency with no default features. It takes headings and their text from the parser's events instead of scanning lines.
  - The check then sees the same headings that Markdown renders. This closes every way of hiding a heading at once: backtick or tilde fences, closed or unclosed, indented code blocks and HTML blocks.
  - The regression test tries each of these. In the spike under `/tmp/pr-review2/`, each was refused and the real README passed.
- **Alternative:** add tilde fences to the line scanner. This was not chosen, because indented code and HTML comments would still need their own special cases.
- **Contract:** no scenario text and no `Verified by` command changes. The scenario already says the README "has the headings"; the parser reads that the way Markdown renders it.
