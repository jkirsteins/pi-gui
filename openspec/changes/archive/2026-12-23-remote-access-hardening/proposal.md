## Why

App Store users will mix app and desktop versions, share one public relay, and give the phone the power to run code on their Mac. Before the public release (TASK-360.14) the rules for this must be written down and proven by focused tests. This change is backlog task TASK-360.13, part of epic TASK-360.

## What Changes

- The protocol README gets a compatibility policy. Every release keeps accepting all older protocol versions. The minimum is raised only for a change that cannot be made backward compatible, and only to a version that shipped in an earlier release of both the app and the desktop. The stale line "This crate supports version 1 only" goes.
- A paired phone that meets a desktop with no common protocol version shows "Update needed", keeps its pairing and its relay connection, and connects again by itself when the desktop comes back with a compatible version. Today it closes the socket and stays on "Update needed" until the app is killed, even after the user updated pi-gui on the Mac. This is the one behaviour change. A spike found the gap.
- A new threat model document, `docs/remote-threat-model.md`, covers the relay operator, a network attacker, a stolen phone and a leaked pairing QR code. Each mitigation names a test, and a test fails when a named test does not exist.
- A cargo test shows that a thread of 5000 transcript entries loads older entries page by page and never all at once.
- Focused tests of the phone core and the desktop bridge cover reconnect after a desktop restart, Mac sleep and wake, a relay redeploy, a network switch and a long time in the background. They use simulated time and events.
- A load test runs 100 rooms in parallel against the local Workers runtime and shows that the frame size and rate limits hold. The relay README records its result.

Not in this change: end-to-end, live-relay, real-desktop or iOS UI runs; padding the handshake replies (TASK-374, named in the threat model as a known item); new user-facing features.

## Capabilities

### New Capabilities

- `remote-reconnect`: how the phone core and the desktop bridge come back after a desktop restart, Mac sleep and wake, a relay redeploy, a network switch and a long time in the background.
- `remote-threat-model`: the threat model document and its check that every mitigation names a test that exists.

### Modified Capabilities

- `remote-protocol`: the README states the compatibility policy and the current supported range, and links the threat model.
- `remote-client-core`: a paired phone keeps its pairing on an incompatible desktop and recovers by itself; a 5000-entry thread pages.
- `relay`: a 100-room load test shows the limits hold, and the README records its result.

## Impact

- Phone core: `crates/pi-remote-core/src/connection.rs` (`on_reply`, the incompatible branch). New tests in `crates/pi-remote-core/tests/versions.rs`, `tests/reconnect.rs` and `tests/mirror.rs`, and a `suspend` helper in `tests/common/mod.rs`.
- Desktop bridge: new tests in `crates/pi-remote-node/tests/bridge.rs`. No bridge code changes.
- Protocol crate: `README.md`, new tests in `tests/readme.rs`, `tests/versions.rs` and the new `tests/threat_model.rs`.
- Relay: new `apps/relay/test/load.test.mjs`, a "Load test" section in `apps/relay/README.md`, a new test in `apps/relay/test/readme.test.mjs`. No relay code changes.
- Docs: new `docs/remote-threat-model.md`, linked from the protocol README.
