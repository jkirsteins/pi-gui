## Why

pi-gui users want to follow and steer their desktop threads from an iPhone (epic TASK-360). The Rust phone core (`crates/pi-remote-core`, TASK-360.7) already pairs, mirrors the desktop and drives threads, but no app draws it yet. This change adds the first native iOS app: a SwiftUI shell that draws the core's view model and forwards events. It is the smallest phone app that is already useful, and the base for every later phone task (rich markdown, cards, TestFlight, new threads, push). This is backlog task TASK-360.8.

## What Changes

- A new SwiftUI app in `apps/ios` with bundle id `me.kirsteins.pi`. It holds no business logic. It draws the core's view model and performs the core's effects: socket (URLSession WebSocket), secure storage (Keychain), timer and randomness.
- One command builds the core for the iOS simulator, generates its Swift bindings (BoltFFI and facet typegen), and builds the app and its UI tests. One command runs the UI tests on a new simulator and deletes it afterwards.
- Guardrails: the app and its UI tests build in the Swift 6 language mode with complete concurrency checking, and every compiler warning fails the build. A command proves this with injected warnings.
- Pairing: the user pastes the pairing text or scans the desktop's QR code with the camera. Both feed the core's `Pair` event. The credentials stay in the Keychain, so a relaunch reconnects without pairing again.
- A banner shows the connection on every screen. The app reports foreground and network path changes to the core, so it reconnects by itself. A debug-only seam lets the end-to-end test inject a network path update, because the simulator cannot change its network.
- The thread list groups threads by project, with status, stage badge, backlog task and the needs-you mark.
- An opened thread shows the live transcript. Messages show as plain text, and a run of tool calls folds into one row the user can expand. Older entries load on scroll. The composer sends, steers, queues and stops.
- The core's view model gains a `screen`, a `banner` and drawable transcript `items` with folded tool groups.
- The core's demo host gets a run of tool calls in one thread and a longer streamed reply, so UI tests and App Review can see them.
- UI tests (XCUITest) run every flow against the demo host. One end-to-end test runs the simulator app against a local relay and a real pi-gui desktop in test mode.

## Capabilities

### New Capabilities

- `ios-app`: the iOS app in `apps/ios`: its build, guardrail and test commands, pairing by paste and scan, the banner, the thread list, the transcript view, the composer, and the end-to-end flow against a real desktop.

### Modified Capabilities

- `remote-client-core`: the view model names the screen and the connection banner, and gives drawable transcript items with runs of tool entries folded into groups.

## Impact

- New: `apps/ios/` (project spec, Swift sources, UI tests, `scripts/ios.mjs`, README), `crates/pi-remote-core/boltffi.toml`, `crates/pi-remote-core/src/bin/codegen.rs`, `src/items.rs`, the tests `screen.rs` and `items.rs`, and `apps/desktop/tests/production/ios-app.spec.ts`.
- Changed: `crates/pi-remote-core` (`Cargo.toml`, `view.rs`, `app.rs`, `demo.rs`), `.gitignore`, `apps/desktop/tests/helpers/remote-bridge.ts` (a shared `turnOnPhoneAccess` helper), `apps/desktop/tests/core/remote-api.spec.ts` (uses that helper), `docs/remote-architecture.md`.
- No new Rust dependency. No change to the desktop app, the relay, `crates/pi-remote-protocol` or the wire protocol.
- Out of scope: markdown and syntax highlighting (TASK-360.19), SwiftLint, swift-format, Rust workspace lints and commit hooks (TASK-360.20), cards, new threads, push notifications, TestFlight, App Attest, settings, attachments, CI.
