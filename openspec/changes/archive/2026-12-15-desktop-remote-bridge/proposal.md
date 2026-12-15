## Why

The iOS companion app (epic TASK-360) reaches the desktop only through the relay. So the desktop must hold an encrypted channel to the relay and to the paired phone. The repository rules keep networking and crypto out of Electron main and the renderer. The user wants Rust to grow inside pi-gui. This change adds the desktop end of the channel: a Rust bridge in its own Electron utility process, switched by one Settings row. This is backlog task TASK-360.4. The remote API (TASK-360.5) and the pairing UI (TASK-360.6) build on it.

## What Changes

- New crate `crates/pi-remote-node`. It holds a sans-IO bridge state machine and, behind the cargo feature `node`, a napi-rs binding of one class. The state machine signs into the relay with an Ed25519 key, sends heartbeats, reconnects with backoff, answers the phone's Noise handshake with `pi-remote-protocol`, and counts the phone as connected only after its first frame decrypts. It reads no clock and no randomness of its own. Tests drive it with `cargo test` and a fixed clock.
- The JSON types between the Rust bridge and its JS shell are generated from Rust with typeshare into `crates/pi-remote-node/generated/pi-remote-node.ts`. A test fails when the file is stale.
- A test phone, `crates/pi-remote-node/examples/test_phone.rs`. It pairs or reconnects through a relay, sends `subscribe` and waits for an encrypted `state_snapshot`.
- The desktop build makes one universal macOS addon (arm64 and x86_64 in one file) at `apps/desktop/out/native/pi_remote_node.node`. The packaged app carries it in `app.asar.unpacked`.
- A new utility process, "pi-gui remote bridge". Its entry only opens the WebSocket (Node's built-in `WebSocket`), runs timers and passes bytes and events between the socket, the Rust bridge and main.
- A main-side owner runs that process only while phone access is on. It keeps the desktop identity (a Noise key and an Ed25519 relay key) in a file encrypted with Electron `safeStorage`, which is backed by the macOS Keychain. It keeps the device registry in memory. It forwards wake from sleep to the bridge, and shows a crash of the bridge as "Stopped unexpectedly" without restarting it.
- For the round trip proof only, main answers each `subscribe` from the phone with an empty `state_snapshot`. TASK-360.5 replaces this answer with the real projection.
- Settings > General gets one "Phone access" row on macOS: an on/off switch, off by default, and one status line: Off, Connecting, Connected to relay, Reconnecting or Stopped unexpectedly. The renderer gets the switch through one validated IPC call and the status through the existing state push.
- The relay URL is a stored setting that defaults to `wss://pi-relay.kirsteins.me`. It has no editing UI.
- A check script packages pi-gui for arm64 and for x64 and runs a packaged smoke test against each. The x64 app runs under Rosetta. This check exists because acceptance criterion 3 of TASK-360.4 asks that the addon builds and loads in packaged pi-gui for macOS arm64 and x64.

## Capabilities

### New Capabilities

- `desktop-remote-bridge`: the desktop's connection to the relay and to the paired phone. It covers the Rust bridge, the utility process and its lifetime, the desktop identity, the Settings row, reconnecting, crash handling and the packaged addon.

### Modified Capabilities

None.

## Impact

- New: `crates/pi-remote-node/` (`Cargo.toml`, `build.rs`, `src/lib.rs`, `src/io.rs`, `src/bridge.rs`, `src/node.rs`, `examples/test_phone.rs`, `tests/bridge.rs`, `tests/generated.rs`, `generated/pi-remote-node.ts`), `apps/desktop/electron/remote/` (owner, process launcher, entry, identity), `apps/desktop/scripts/build-remote-addon.mjs`, `apps/desktop/scripts/check-packaged-remote-bridge.mjs`, `apps/desktop/tests/core/remote-bridge.spec.ts`, `apps/desktop/tests/production/packaged-remote-bridge.spec.ts`.
- Changed: root `Cargo.toml` and `Cargo.lock`, `apps/desktop/package.json` (build script), `apps/desktop/scripts/dev.mjs`, `apps/desktop/electron.vite.config.mjs`, `apps/desktop/electron/main.ts`, the ui-state decoder, desktop state and IPC contracts, preload, the Settings General section, both message catalogs, `apps/desktop/tests/unit/ipc-request-validation.spec.ts`, `apps/relay/test/wrangler-dev.mjs` (restart on the same port), `.prettierignore`, `eslint.config.mjs`, `docs/remote-architecture.md`, `docs/architecture.md`, `apps/desktop/README.md`.
- Every macOS desktop build, dev or release, builds the addon, so it needs Rust with the `aarch64-apple-darwin` and `x86_64-apple-darwin` targets (confirmed by the user). The build script adds a missing target and fails with a clear message without `cargo`. Builds outside macOS skip the addon. No CI workflow changes.
- Release artifacts stay arm64 only; this change does not add release targets.
- Later subtasks build on it: TASK-360.5 replaces the placeholder answer, and TASK-360.6 adds pairing UI, saves the device registry and grows the row into a section.
