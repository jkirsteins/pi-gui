# Proposal

## Why

The iOS companion app (epic TASK-360) needs all of its logic in a Rust Crux core. Then the logic can be tested without a device, and future native pi-gui clients can reuse it. The SwiftUI shell (TASK-360.8) only draws state and performs effects. The user must always see whether the desktop is reachable, and the app must recover by itself. This is backlog task TASK-360.7.

## What Changes

- A new crate `crates/pi-remote-core/`, a member of the root Cargo workspace, built on crux_core 0.20.0 as proven by the spike in `spikes/remote-foundation/crux-ios/`.
- Pairing from the text of a scanned pairing code, with the handshake of `pi-remote-protocol`. The core makes a random phone id once per pairing for the relay URL. Credentials, with the phone id, go to secure storage through an effect. A later start reconnects without a secret.
- Connection states: starting, unpaired, connecting, online, desktop offline, reconnecting, in use elsewhere, incompatible, revoked and demo. The core follows the relay's one-phone protocol: the URL `/v1/rooms/<room>/phone/<phone id>`, presence messages, `ping` when the socket opens and every 5 s, a new handshake after each `online`, and a socket close after the desktop refuses the handshake. When the relay replaces the socket because this phone connected again (code 4409), the core stops retrying until the shell reports foreground, so two connections cannot replace each other in a loop. When the relay refuses it because another phone holds the room (code 4403), the core shows that and keeps retrying with backoff.
- Recovery: exponential backoff with jitter after a lost socket, an immediate retry on foreground or a network change, a silent-socket check, and a full resync after the desktop returns, without pairing again.
- A mirror of the desktop projection (snapshot, numbered changes, gap recovery) and view models for the thread list by project, the open thread's transcript with paging and streaming, and the composer (send, steer, queue, stop).
- While the desktop is unreachable, the last view stays visible, marked stale, with commands disabled.
- A demo host inside the core that simulates a desktop with projects, running threads, streaming replies and a thread with the needs-you mark (standing for an open card).
- Every effect (socket, secure storage, timer, randomness, render) is a Crux effect. Cargo tests drive every state with a fake shell, a fake desktop that runs the real protocol crate, fake time and fixed random values.
- One BoltFFI object for shells, a typegen test that generates the shell's Swift types under cargo, and a compile check for Linux that proves the core needs no Apple API.
- The projection wire types fill the placeholders of `crates/pi-remote-protocol/src/envelope.rs`. The committed TypeScript and Swift files are regenerated, and the crate README records the shapes and rules for the desktop side (TASK-360.5).
- **BREAKING** (internal only): the placeholder variants `StateSnapshot { seq }`, `StateChange { seq }`, `Command { id }` and `CommandResult { id, ok }` get their real payloads. No released peer uses them.

## Capabilities

### New Capabilities

- `remote-client-core`: the phone's Crux core: pairing and stored credentials, connection states and recovery, the projection mirror and view models, the stale read-only view, the demo host, the FFI object and portability.

### Modified Capabilities

- `remote-protocol`: the envelope gains the projection types and the variants subscribe, page request and transcript page, and the README gains a `### Projection` section with the shapes and the change rules.

## Impact

- Code: new `crates/pi-remote-core/` (source, tests); `crates/pi-remote-protocol/src/envelope.rs`, its `generated/` files, two test helpers that build placeholder messages, and its `README.md`; the root `Cargo.toml` members and `Cargo.lock`; a new check script `scripts/check-remote-core-portable.mjs`.
- No desktop, relay, iOS app or CI change. TASK-360.5 builds the desktop side against the new types and may adjust fields in its own change.
- `pnpm check:rust` covers the new crate (fmt, clippy with warnings denied, tests).
