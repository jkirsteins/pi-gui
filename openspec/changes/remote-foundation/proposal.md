## Why

The iOS companion epic (TASK-360) builds on Rust crates, a Cloudflare relay and an iOS app. None of them exist in the repository yet. Five assumptions carry the whole epic. If one of them is false, most later subtasks need a new plan. This change proves them with real runs, keeps the proofs in the repository so they can run again, and writes down the epic's decisions where later workers find them. It is backlog task TASK-360.1.

## What Changes

- Add a root Cargo workspace with a placeholder `pi-remote-protocol` crate, and one documented command, `pnpm check:rust`, that runs `cargo fmt --check`, `cargo clippy` with warnings denied and `cargo test` on the whole workspace.
- Add committed spikes under `spikes/remote-foundation/`, one per assumption:
  - (a) a Crux 0.20 core with BoltFFI Swift bindings, built from the command line and run in a new iOS simulator;
  - (b) a napi-rs addon loaded in an Electron utility process of a packaged macOS pi-gui build;
  - (c) a relay Worker with a SQLite-backed Durable Object that uses WebSocket Hibernation, relays frames and reports a disconnect;
  - (d) a push route on that Worker that signs an ES256 JWT with WebCrypto and calls APNs with `fetch`;
  - (e) two Rust peers that run a Noise handshake (`snow`) through the relay.
- Checks run (a), (b), (c), (d) and (e) again on this machine, with the relay on the local Workers runtime (`wrangler dev`). They need no cloud login, no APNs key, and deploy nothing.
- The implementer runs two cloud proofs once: the relay and the Noise peers on the deployed Workers Free plan, and a real APNs sandbox push to the iOS simulator. The evidence goes into the doc. A doc check fails when the evidence is missing.
- Add `docs/remote-architecture.md`. It records every confirmed decision of the epic, the repository layout for crates, relay and iOS app, how to run the checks, and the result of each assumption with versions and commands. `docs/architecture.md` links to it.

## Capabilities

### New Capabilities

- `remote-foundation`: the Rust workspace check, the five assumption proofs and the remote architecture doc.

### Modified Capabilities

None.

## Impact

- New: `Cargo.toml`, `Cargo.lock`, `crates/pi-remote-protocol/`, `spikes/remote-foundation/`, `scripts/check-rust.mjs`, `scripts/check-rust.test.mjs`, `scripts/remote-architecture-doc.test.mjs`, `apps/desktop/tests/production/remote-napi-addon.spec.ts`, `docs/remote-architecture.md`.
- Changed: root `package.json` (one script), `.gitignore`, `eslint.config.mjs` (ignores for generated output), `docs/architecture.md` (one link).
- No change to shipped pi-gui behaviour. The napi spike stages its files into a separate package output only while its check runs.
- Machine needs: Rust 1.95 with the `aarch64-apple-ios-sim` target (the check adds it with rustup), Xcode 27, xcodegen, an iOS simulator runtime, Node and pnpm. The BoltFFI CLI is installed into `target/tools` by the check.
- Cloud: one spike Worker `pi-remote-spike` and its Durable Object namespace on the publisher's Cloudflare account, deployed once through the Cloudflare MCP tools. One App ID `me.kirsteins.pi-remote.spike` may be registered under Apple team `FN5YR78T7X`.
- Out of scope: the real protocol crate (TASK-360.2), the real relay (TASK-360.3), the desktop bridge (TASK-360.4), the Crux client core (TASK-360.7), the iOS app (TASK-360.8), CI (TASK-367) and non-macOS builds.
