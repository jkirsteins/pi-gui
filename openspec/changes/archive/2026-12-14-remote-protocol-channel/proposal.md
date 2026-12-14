# Proposal

## Why

The pi-gui desktop and the iOS companion app (epic TASK-360) must speak exactly one protocol through a shared relay that must never read it. This change fills the placeholder crate `crates/pi-remote-protocol` with that protocol, so the desktop (through the napi addon of TASK-360.4) and the phone (through the Crux core of TASK-360.7) use one implementation of the security-critical code. This is backlog task TASK-360.2.

## What Changes

- The crate gets a sans-IO Noise channel. It does no networking, no file or keychain access, reads no clock and has no randomness of its own. Callers pass in bytes, the current time and random seeds, and get bytes and results back.
- Pairing: the desktop makes a pairing payload (relay URL, room id, desktop public key, one-time pairing secret). The payload has a stable text form that fits in a QR code. The phone pairs once with the secret, and later reconnects with its stored keys only.
- A device registry on the desktop side holds known device keys, revoked device keys and outstanding pairing secrets with their expiry. It refuses used, expired or unknown secrets and unknown or revoked device keys. It has an in-memory form that serializes to JSON, so the desktop can persist it later.
- Version negotiation in the handshake. Both peers learn the agreed version, or a distinct incompatible-version result that names both supported ranges.
- Encrypted frames: tampered, replayed, reordered and wrongly keyed frames are refused and never delivered. The first refused frame closes the session.
- The message envelope (handshake, presence, state snapshot, state change, command, command result, push registration) is defined once in Rust with minimal payloads. Generated TypeScript and Swift types are committed, and a test fails when they are stale. The TypeScript types serve the desktop. The Swift types serve Swift code in the iOS app that reads envelope JSON outside the Rust core, such as the SwiftUI shell.
- A crate README documents the protocol and the threat model, including what the relay can and cannot see.
- **BREAKING** (internal only): the placeholder constant `PROTOCOL_VERSION` is replaced by the supported version range. Nothing uses it today.

## Capabilities

### New Capabilities

- `remote-protocol`: the end-to-end encrypted, versioned channel between the pi-gui desktop and a paired phone: pairing payload, pairing and reconnect, the desktop's device registry, version negotiation, frame integrity, the message envelope with its generated types, and the protocol and threat model documentation.

### Modified Capabilities

None.

## Impact

- Code: `crates/pi-remote-protocol/` (source, tests, `generated/`, `README.md`), a new tooling script `scripts/check-cargo-test.mjs` that the scenario checks use to run one named cargo test (design.md Decision 9), one line each in `.prettierignore` and `eslint.config.mjs` to skip the generated TypeScript file, and the layout row in `docs/remote-architecture.md`.
- New Rust dependencies of the crate: `snow` 0.10.3 without its OS random source, `rand_chacha` 0.9, `rand_core` 0.9, `serde`, `serde_json`, `data-encoding` 2, `subtle` 2.4 (already in the tree through snow) and `typeshare` 1.0.5. Dev dependencies: `typeshare-core` 1.13.4 and `qrcode` 0.14.
- Later subtasks build on this: TASK-360.3 (the relay) uses the room id from the payload, TASK-360.4 wraps the crate in the napi addon and persists the registry, TASK-360.5 and later add payload fields, TASK-360.7 uses the crate in the Crux core, and TASK-360.13 writes the compatibility policy.
