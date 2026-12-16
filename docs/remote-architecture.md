# Remote access architecture

This is the architecture of the iOS companion app that follows and steers pi-gui threads through a relay. It belongs to epic TASK-360. This document is the result of subtask TASK-360.1, which proved the risky building blocks with spikes. The spikes are committed under `spikes/remote-foundation/` so anyone can run them again.

## Confirmed decisions

These decisions come from the planning interview with the user on 2026-12-13. They are binding for every subtask of the epic.

1. **The desktop is the source of truth.** The phone holds no authoritative state. It mirrors what the desktop projects to it and sends commands that the desktop validates as strictly as renderer IPC. While offline the phone may show its last view, marked stale and read-only.
2. **A tiny relay reaches the desktop from anywhere.** The relay is one Cloudflare Worker with one SQLite-backed Durable Object per paired desktop (a "room"). Desktop and phone both open outgoing WebSockets, so there are no open ports, no accounts and no database. The relay forwards opaque encrypted frames and reports desktop presence (online or offline). It uses the WebSocket Hibernation API, so idle rooms cost nothing. Backend complexity is added only when there is no other way.
3. **Traffic is end-to-end encrypted with Noise.** The Rust `snow` crate runs the Noise protocol. The user pairs by scanning a QR code shown by the desktop (relay URL, room id, desktop public key and a one-time pairing secret with a short expiry). The desktop confirms each new device and can revoke it. The relay never sees plaintext. Phone access is off by default on the desktop, because a prompt sent to an agent can run code on the machine.
4. **The phone has a Rust core and a native UI.** The core is built with the Crux framework (crux_core 0.20 at planning time, Swift bindings through BoltFFI, Rust-side effects through Crux middleware), chosen for testability. Screens are SwiftUI. The long-term goal is to reuse this Rust code for all of pi-gui, so client logic must not be iOS-specific.
5. **One shared protocol crate.** A Rust crate owns wire types, the Noise handshake, framing and version negotiation. The phone uses it inside the Crux core. The desktop loads the same crate as a napi-rs Node addon in its own Electron utility process. TypeScript and Swift types are generated from the Rust types, with no hand-written second implementation.
6. **MVP features.** Pair; connection banner (online, desktop offline, reconnecting); thread list by project with status, lifecycle stage badge and needs-you mark; live streaming transcript; composer (send, steer or queue while running, Stop); answer every card (questions, quick answers, design and plan approval, amendment, merge, typed reply); start a new thread (local or worktree, Spec or Plan); push notifications when a thread needs the user or finishes.
7. **Push notifications come from the relay itself.** The Worker calls APNs directly with `fetch` and an ES256 JWT signed with WebCrypto. Worker `fetch` negotiates HTTP/2 with APNs, as the open-source projects jonesphillip/paje and f0rc/apns do. A notification carries no thread content. Device tokens travel from the desktop with each push request, so the relay stays stateless.
8. **The audience is every pi-gui user, through the App Store.** One shared relay is hosted by the publisher, with abuse limits. The relay URL is configurable for people who self-host. App and desktop versions negotiate a protocol version, and an incompatible pair shows a clear "update" screen. A built-in demo mode lets App Review and screenshots work without a desktop.
9. **Own infrastructure only.** The publisher's paid Apple Developer Program membership and Cloudflare account are used. The relay lives at a subdomain of kirsteins.me, for example `pi-relay.kirsteins.me`. Relay, iOS app and desktop release each deploy from the repository with one command.
10. **Self-hosting (dogfooding).** Work is ordered so a TestFlight build that can follow and steer threads and answer cards reaches the user's phone early. Later subtasks are driven from the phone. The epic ends when a full pi-gui task, from discussion to merged pull request, is run using only the phone.

Scope change by the user on 2026-12-13: no CI work in this epic (every check runs locally through documented commands, CI is TASK-367) and macOS only (no non-macOS builds of the addon or the phone access for now).

## Repository layout

| Path                         | What                                                                                    | Subtask    |
| ---------------------------- | --------------------------------------------------------------------------------------- | ---------- |
| `Cargo.toml`, `Cargo.lock`   | The one Cargo workspace, resolver 3, edition 2024                                       | TASK-360.1 |
| `crates/pi-remote-protocol/` | Wire types, Noise handshake, framing, version negotiation. See its README.              | TASK-360.2 |
| `crates/pi-remote-node/`     | napi-rs addon that the desktop loads in its own utility process                         | TASK-360.4 |
| `crates/pi-remote-core/`     | Crux client core with BoltFFI bindings                                                  | TASK-360.7 |
| `apps/relay/`                | Cloudflare Worker and Durable Object, a pnpm workspace member with a `typecheck` script | TASK-360.3 |
| `apps/ios/`                  | SwiftUI app with an xcodegen `project.yml`, no `package.json` so pnpm ignores it        | TASK-360.8 |
| `spikes/remote-foundation/`  | The proofs of this task. A later subtask may delete a spike once real code covers it.   | TASK-360.1 |

Only the root `Cargo.toml`, `crates/pi-remote-protocol/`, `crates/pi-remote-node/`, `crates/pi-remote-core/`, `apps/relay/`, `apps/ios/` and `spikes/remote-foundation/` exist today.

## How to check

All commands run from the repository root. Rust lives in `~/.cargo/bin`, which agent shells may not have on `PATH`, so every script here puts it first on `PATH` itself.

| Command                                                                                                                                                             | What it proves                                                                                            | Time (this Mac)                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `pnpm check:rust`                                                                                                                                                   | `cargo fmt --check`, `cargo clippy -D warnings` and `cargo test` pass                                     | about 1 min cold                     |
| `bash spikes/remote-foundation/crux-ios/check.sh`                                                                                                                   | (a) Crux core in a new iOS simulator                                                                      | about 5 min cold, 2 warm             |
| `bash spikes/remote-foundation/napi-electron/check.sh`                                                                                                              | (b) napi-rs addon in the packaged app                                                                     | about 4 min                          |
| `node plugins/lifecycle/bin/check.mjs spikes/remote-foundation/relay/test/relay.test.mjs "<test name>"`                                                             | (c), (d) and (e) on `wrangler dev`                                                                        | seconds, plus the Rust build for (e) |
| `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "<test name>"`                                                                                 | The relay (TASK-360.3) on `wrangler dev`                                                                  | about 1 min for all                  |
| `node scripts/check-cargo-test.mjs pi-remote-node bridge <test name>`                                                                                               | The Rust bridge state machine with a fixed clock (TASK-360.4)                                             | seconds                              |
| `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts` | The desktop bridge on the real Electron surface with a local relay                                        | about 3 min                          |
| `node apps/desktop/scripts/check-packaged-remote-bridge.mjs`                                                                                                        | The packaged arm64 and x64 (Rosetta) apps load the addon and connect                                      | about 6 min                          |
| `node apps/ios/scripts/ios.mjs build`, `guardrails` or `test`                                                                                                       | The iOS app (TASK-360.8): build, Swift 6 guardrails, UI tests on a new simulator. See apps/ios/README.md. | minutes                              |
| `node plugins/lifecycle/bin/check.mjs scripts/remote-architecture-doc.test.mjs "<test name>"`                                                                       | this document and the secret scan                                                                         | under 1 s                            |

None of them needs a cloud login or the APNs key, and none deploys anything. The relay spike is its own pnpm project: run `pnpm --dir spikes/remote-foundation/relay install --ignore-workspace --frozen-lockfile` once first.

## Relay

The relay Worker (TASK-360.3) is in `apps/relay/`. See [apps/relay/README.md](../apps/relay/README.md) for the protocol, limits, deploy and self-hosting.

A phone proves itself to the relay before the relay treats it as the room's phone (TASK-360.16). The relay sends a challenge, and the phone answers with an Apple App Attest attestation of a new key (the first time, only while the desktop admits its id) or an assertion by that key (later). The relay checks Apple's certificate chain, the app id and the challenge, and keeps only the key of the room's last attested phone. The simulator and tests use a development proof that only a relay in development mode accepts. Details are in the [App Attest section](../apps/relay/README.md#app-attest).

## Desktop bridge

The desktop end of the channel (TASK-360.4) is the Rust crate `crates/pi-remote-node/`: a sans-IO bridge state machine plus, behind the cargo feature `node`, a napi-rs addon. Electron main runs it in its own utility process, "pi-gui remote bridge", only while Settings > General > Phone access is on (macOS only). The identity (a Noise key and an Ed25519 relay key) is kept encrypted with Electron `safeStorage`. The spike results and decisions are in [the change's design](../openspec/changes/desktop-remote-bridge/design.md).

## Desktop remote API

Main serves one phone view per phone connection (TASK-360.5, `apps/desktop/electron/remote/`). The phone is one more view of main's state, like a window: every `subscribe` gets a full `state_snapshot`, then numbered `state_change` messages, at most one per 50 ms (the generic push scheduler in `electron/windows/push-scheduler.ts`, shared with the window pushes). The phone's open thread is its own target and never changes what a window shows or selects.

- **Projection.** Projects and threads come from the sidebar's model (`buildThreadSidebarModel`). A thread has its title, lower-case stage and backlog task (from `splitStageTitle`), status and `needs_you`, which is the sidebar's waiting dot. Archived threads are left out. The open thread's transcript holds user and assistant text and one-line tool rows, numbered from 0, in pages of 50 newest first. Diffs, terminal, settings, pickers, attachments, thinking and extension views are left out.
- **Limits.** Every message fits the 65519-byte plaintext limit: titles are cut to 120 characters, the thread list to 100 threads and 32768 bytes, an entry text to 8192 bytes (ending in ` [trimmed]`), pages shrink to fit, and a change that does not fit is sent as a snapshot.
- **Commands.** `send`, `steer`, `queue` and `stop`, checked by `expectPhoneCommand` like the matching window request. An invalid command, an unknown or archived thread, empty text, or text starting with `/` or `!` gets `ok: false` and changes nothing. A phone message never touches the desktop composer's draft, attachments or queued-message edit.
- **The mark.** A user message sent from the phone shows "Sent from phone" in the desktop transcript, also after a restart. The driver writes a `pi-gui.sent-from` custom entry in the pi session file right before the user message, so it is that message's parent. The entry does not reach the model.
- **Protocol types.** The desktop uses only the types generated from `crates/pi-remote-protocol`; `scripts/remote-protocol-types.test.mjs` guards it.

The decisions and spike results are in [the change's design](../openspec/changes/desktop-remote-api/design.md).

## Assumptions and proof

Tested on 2026-12-14. Machine: macOS 27.0.1, Apple silicon, Rust 1.95.0, Xcode 27.0 (27A266a), iOS 26.3 simulator runtime, Node 26.4.0, pnpm 10.25.0.

### (a) A Crux core with BoltFFI bindings runs in the iOS simulator

**Result:** Holds

**Versions:** crux_core 0.20.0, boltffi and boltffi_cli 0.32.1, facet 0.46.5, Xcode 27.0, xcodegen 2.46.0, iOS 26.3 simulator.

The Crux counter example on crux `master` does not compile against crux_core 0.20.0. The example at tag `crux_core-v0.20.0` does, with two changes: `EffectId(id)` instead of `EffectId::from(id)`, and `boltffi::scaffolding!()` plus `#[boltffi::export]` on the struct for boltffi 0.32.1. The Xcode link needs `ARCHS=arm64`, because the xcframework holds only the arm64 simulator slice.

**Commands:**

```sh
bash spikes/remote-foundation/crux-ios/check.sh
```

**Output:** the script builds the core, the Swift package and the types package, builds the app, creates and boots a new simulator, launches the app and prints `CRUX_SPIKE_VIEW=Count is: 1`. It then deletes the simulator. Cold run 4 min 53 s.

### (b) A napi-rs addon loads in a utility process of the packaged app

**Result:** Holds

**Versions:** napi 3.17.0, napi-derive 3.8.0, napi-build 2.7.0, Electron 37.10.3, electron-builder with the repository's `electron-builder.yml`.

A `cdylib` built with `cargo build --release` only needs a copy to a `.node` file, and `@napi-rs/cli` is not needed. The existing `asarUnpack: "**/*.node"` rule puts it in `app.asar.unpacked`. The spike stages the addon and an entry script in `target/napi-spike-stage/` (gitignored, outside the normal package input) and packages with a temporary electron-builder config that extends `electron-builder.yml` and maps the stage to `out/remote-spike` inside the app, into `apps/desktop/release-remote-spike/`. It fails if `apps/desktop/out/remote-spike` exists. In `electronApp.evaluate` the entry path is built as a string, because dynamic `import()` is not available there.

**Commands:**

```sh
bash spikes/remote-foundation/napi-electron/check.sh
```

**Output:** the packaged app (signed with the local Apple Development identity, not notarized) forks `app.asar/out/remote-spike/entry.js` as a utility process, which reports `{ ok: true, processType: "utility", sum: 5 }`. The Playwright test `a napi-rs addon loads in a utility process of the packaged app` passes. Run time 4 min 12 s.

### (c) The relay Worker and Durable Object forward frames and report a disconnect

**Result:** Holds

**Versions:** wrangler 4.173.1, workerd 1.20261208.1, compatibility date 2026-12-01, Node 26.4.0 (global `WebSocket`).

A SQLite-backed Durable Object (`new_sqlite_classes`) accepts sockets with `ctx.acceptWebSocket(ws, [role])`, keeps no state in memory, forwards each message to the other role in `webSocketMessage` and sends `{"presence":"peer-left","role":"a"}` from `webSocketClose`. This is the WebSocket Hibernation API. It also holds on the deployed Workers Free plan (see "Deployed relay run").

**Commands:**

```sh
pnpm --dir spikes/remote-foundation/relay install --ignore-workspace --frozen-lockfile
node plugins/lifecycle/bin/check.mjs spikes/remote-foundation/relay/test/relay.test.mjs "two clients exchange text and binary frames and the other learns of a disconnect"
```

**Output:** `ok: "two clients exchange text and binary frames and the other learns of a disconnect"`. The test sends a text frame from "a", a binary frame from "b", closes "a" and sees the presence notice at "b".

### (d) The push route signs an ES256 JWT with WebCrypto and calls APNs with fetch

**Result:** Holds

**Versions:** wrangler 4.173.1, workerd 1.20261208.1, APNs HTTP/2 provider API (sandbox host `api.sandbox.push.apple.com`).

The route imports a PKCS#8 P-256 key with `crypto.subtle.importKey`, signs `header.claims` with ECDSA SHA-256 (WebCrypto already returns the raw r and s form that JWS needs), and posts to `/3/device/<token>` with `apns-topic`, `apns-push-type: alert` and `apns-priority: 10`. The APNs origin comes only from the Worker environment, never from the request. The route answers 401 unless the request carries `Authorization: Bearer <PUSH_BEARER>`, and always answers 401 when the Worker has no `PUSH_BEARER`. The APNs key is never a Worker secret: `push-once.mjs` reads it locally and sends it in the one request. The real push to the iOS simulator returned `status: 200` (see "APNs sandbox push"). Two earlier real attempts failed because of the key and the topic; they are kept there as history.

**Commands:**

```sh
node plugins/lifecycle/bin/check.mjs spikes/remote-foundation/relay/test/relay.test.mjs "the push route needs the bearer secret and sends a signed APNs request"
```

**Output:** `ok: "the push route needs the bearer secret and sends a signed APNs request"`. A local mock APNs server receives `POST /3/device/abcd` with the topic, push type and a JWT whose header is `{"alg":"ES256","kid":"TESTKEY123"}` and whose signature verifies with the throwaway public key.

### (e) Two Rust peers complete a Noise handshake through the relay

**Result:** Holds

**Versions:** snow 0.10.3, tokio-tungstenite 0.30 (feature `native-tls`), `Noise_XX_25519_ChaChaPoly_BLAKE2s`.

The Rust crate `pi-remote-noise-spike` joins one room as "b" (responder) and "a" (initiator), runs the three-message XX handshake over binary frames and sends one encrypted message each way. The same binary works against `ws://` and `wss://`.

**Commands:**

```sh
node plugins/lifecycle/bin/check.mjs spikes/remote-foundation/relay/test/relay.test.mjs "two Rust peers complete a Noise XX handshake through the relay"
```

**Output:** `ok: "two Rust peers complete a Noise XX handshake through the relay"`. The spike prints `NOISE_OK initiator=pong responder=ping`.

## Deployed relay run

Run on 2026-12-14 against the deployed Worker `pi-remote-spike` at `pi-remote-spike.janis-kirsteins.workers.dev`, on the Cloudflare Workers Free plan (as stated by the user; the plan is not readable through the Cloudflare MCP connection).

Deploy steps, all through the Cloudflare MCP tools (no `wrangler login`, no `wrangler deploy`): `PUT /accounts/{id}/workers/scripts/pi-remote-spike` with a multipart body (the single file `src/worker.js`, a `ROOM` Durable Object binding and migration `v1` with `new_sqlite_classes: ["Room"]`), then `POST .../workers/scripts/pi-remote-spike/subdomain` with `{"enabled": true}`. Before the deploy the account had the Workers `gentle-block-c5c6`, `songgame` and `survidle-sync` and one Durable Object namespace (`survidle-sync_WorldObject`). After it, only `pi-remote-spike` and its namespace `pi-remote-spike_Room` were added.

```sh
node spikes/remote-foundation/relay/relay-client.mjs wss://pi-remote-spike.janis-kirsteins.workers.dev --idle 15
cargo run --locked -q -p pi-remote-noise-spike -- wss://pi-remote-spike.janis-kirsteins.workers.dev
```

Output (the relay client waits 15 seconds between frames, longer than the roughly 10 seconds after which an idle Durable Object may hibernate, so the run crossed hibernation; it took 45 s):

```text
b got: hello-from-a
a got: 010203
b got: {"presence":"peer-left","role":"a"}
RELAY_OK
NOISE_OK initiator=pong responder=ping
```

The Worker stays deployed, without secrets, as a record of the run. TASK-360.3 deploys the real relay on `pi-relay.kirsteins.me`.

## APNs sandbox push

**iOS app bundle id: `me.kirsteins.pi`.** The user chose it as the final bundle id of the iOS app, so TASK-360.8, TASK-360.10 and TASK-360.14 use it. The spike app uses the same id, and the App ID `me.kirsteins.pi` with the Push capability is registered under Apple team `FN5YR78T7X`. It was registered by Xcode automatic signing (`boltffi pack apple --overlay boltffi-device.toml`, then `xcodebuild` for `generic/platform=iOS` with `DEVELOPMENT_TEAM=FN5YR78T7X CODE_SIGN_STYLE=Automatic -allowProvisioningUpdates`). No other App ID was registered.

Succeeded on 2026-12-14 against `api.sandbox.push.apple.com`, through the deployed spike Worker. The spike app (bundle id `me.kirsteins.pi`, key id `A73TG8U67Y`, team `FN5YR78T7X`, `aps-environment` entitlement) registered for remote notifications in a new iOS 26.3 simulator and received a real device token. The key is read from the login keychain and piped into `push-once.mjs`. It is never written to a file, and it is not a Worker secret.

```sh
PUSH_BEARER=$(cat /tmp/pi-remote-spike-bearer) node spikes/remote-foundation/relay/push-once.mjs --url https://pi-remote-spike.janis-kirsteins.workers.dev --key-file <(security find-generic-password -s apns-authkey -a A73TG8U67Y -w | base64 -d) --key-id A73TG8U67Y --team-id FN5YR78T7X --topic me.kirsteins.pi --device-token-file /tmp/pi-remote-spike-token
```

Output:

```text
status: 200
apns-id: D8816FDE-ECA6-7553-5677-7AB910F5B222
body:
```

History of failed attempts, all on 2026-12-14:

1. Key id `J8ZGU3RXT4`, topic `me.kirsteins.pi-remote.spike`: `status: 403`, `apns-id: 0979830B-6601-984E-3B40-24764D5ED8BC`, `{"reason":"InvalidProviderToken"}`. APNs did not accept that key.
2. Key id `A73TG8U67Y`, topic `me.kirsteins.pi-remote.spike` (no App ID registered): `status: 400`, `apns-id: 35C13DB4-9B6C-FB7B-7A26-5740D6AEA7F1`, `{"reason":"TopicDisallowed"}`.

The bearer secret `PUSH_BEARER` was deleted from the Worker after the run, and the Worker's secret list was read back from the API as empty. The device token and bearer files and the simulator were deleted.

Secrets left on the Worker: none
