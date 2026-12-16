## Context

See `proposal.md` for why. The epic's decisions in `docs/remote-architecture.md` are binding. Fixed for this change by the user:

- Rust core, thin JS shell. The crate `crates/pi-remote-node` is the napi-rs addon. The bridge logic is a sans-IO Rust state machine in it: relay sign-in, the Noise responder handshake through `pi-remote-protocol`, the session, heartbeat and backoff decisions, and "the phone is connected only after its first frame decrypts". Tests use `cargo test` and a fixed clock. The JS of the utility process only opens the WebSocket (Node's built-in `WebSocket`), runs timers and passes bytes and events on. No async runtime and no TLS stack in the addon.
- The room holds exactly one phone (2026-12-14), so the bridge has one phone session.
- The bridge runs in its own Electron utility process. Main talks to it over a narrow message interface. Networking and crypto never run in main or the renderer.
- Settings gets one "Phone access" row: a switch, off by default for new and existing users, and one status line (Off, Connecting, Connected to relay, Reconnecting, Stopped unexpectedly). "Stopped unexpectedly" shows a crash. Turning the switch off and on, or restarting the app, recovers. The relay URL is a stored setting with the default `wss://pi-relay.kirsteins.me` and no editing UI. No pairing UI, QR code, phone list, confirm, revoke or URL editing (TASK-360.6).
- No CI work. macOS only.

Decisions by the lead that this design follows: the identity persists across restarts and its private keys are not stored in plain text; the device registry is only passed in and out (TASK-360.6 saves it); the round trip proof is main answering `subscribe`; main forwards wake from sleep; tests simulate wake through a test hook; tests stop and restart the local relay.

## Goals / Non-Goals

Goals: the scenarios in `specs/desktop-remote-bridge/spec.md`, and a desktop endpoint that TASK-360.5 and TASK-360.6 extend without changing the bridge's shape.

Non-goals:

- No remote API, projection, commands or transcript pages (TASK-360.5). Main's only answer is the placeholder snapshot of Decision 9.
- No pairing UI, QR code, phone list, confirm or revoke, no saved device registry, no relay URL editing (TASK-360.6).
- No push notifications (TASK-360.12). No Windows or Linux build of the addon. No CI.
- No change to `spikes/remote-foundation/`, to `pi-remote-protocol` or to the relay Worker.

## Pre-design spikes

All spikes ran on 2026-12-15 in `/tmp/rb-spike`, outside the worktree. Machine: macOS 27, Apple silicon, Rust 1.95.0, Node 26.4.0, pnpm 10.25.0, Electron 37.10.3 (its Node is 22.21.1), wrangler 4.173.1 running a copy of `apps/relay`. A throwaway cdylib used napi 3.17.0, napi-derive 3.8.0, napi-build 2.7.0, ed25519-dalek 3.0.0, sha2 0.11, getrandom 0.3 and `pi-remote-protocol` from this worktree.

| #   | What was tested                                    | Result                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Node `WebSocket` in an Electron 37 utility process | Holds. `typeof WebSocket` is `"function"` in a utility process forked by Electron 37.10.3 (Node 22.21.1). With `binaryType = "arraybuffer"` it opened `ws://127.0.0.1:8799/v1/rooms/<room>/desktop`, got the challenge, and the relay answered `{"type":"ready","phone":false}` to the auth. A second desktop with the same key replaced it, and the first socket's `close` event had code 4409 and reason `replaced`.       |
| 2   | Rust relay auth                                    | Holds. ed25519-dalek 3.0.0 (`SigningKey::from_bytes(seed)`, `sign`) and sha2 0.11 made the room id and the signature over `pi-relay-auth-v1\n<room>\n<nonce>`. The relay accepted it. ed25519-dalek 3 uses curve25519-dalek 5.1.0, the version `pi-remote-protocol` already uses, so the lock file gets one curve25519-dalek.                                                                                                |
| 3   | A refused WebSocket in Electron's Node 22.21.1     | Trap. A connection to a closed port fires `error` and then never fires `close`, and `readyState` stays 0. Node 26.4.0 fires both. So the JS shell reports an `error` as a close with code 1006 (Decision 6).                                                                                                                                                                                                                 |
| 4   | Relay stopped, frozen and restarted                | A killed relay closed the open socket with code 1006 after about 4 s. With the relay's processes frozen by SIGSTOP, the open socket stayed open and silent, and a new connection hung in CONNECTING (the kernel accepts the TCP connection, nobody answers the upgrade) until SIGCONT. So the bridge needs a silence timeout that also covers a connecting socket (Decision 4). SIGSTOP is a usable "network loss" in tests. |
| 5   | `safeStorage` on macOS                             | Holds. `isEncryptionAvailable()` is true, `encryptString` output starts with `v10`, has no plaintext and round-trips, in 15 ms with no prompt on first use. The Keychain item is `<app name> Safe Storage`, where the app name is the one `app.setName` sets at the top of main (for pi-gui: `pi Safe Storage`).                                                                                                             |
| 6   | The same Keychain item from another binary         | Trap. A copy of the same Electron, signed again ad hoc, hung on its first `safeStorage` call (a Keychain prompt; `SecurityAgent` started) because the item was made by the other binary. Tests use the dev Electron and the packaged smoke test uses a locally signed app, so they would block each other and could add prompts to the user's real app.                                                                      |
| 7   | `--use-mock-keychain`                              | Holds. With `app.commandLine.appendSwitch("use-mock-keychain")` before `ready`, the re-signed copy did not prompt, a new app name made no Keychain item, and the output still started with `v10` and round-tripped. So tests run with a mock Keychain (Decision 7).                                                                                                                                                          |
| 8   | One universal addon                                | Holds. `cargo build --release --target aarch64-apple-darwin` and `--target x86_64-apple-darwin`, then `lipo -create`, gave one 2.6 MB file with both slices. It loaded in the arm64 Electron and, under Rosetta, in the x64 Electron (utility process `process.arch` `"x64"`). The x64 bridge also signed into the relay, and a `pi-remote-protocol` handshake round trip passed inside the addon.                           |
| 9   | A packaged x64 pi-gui under Playwright             | Holds. In a copy of the repository, `electron-builder --mac --x64 --dir` built `release-x64/mac/pi-gui.app` (x86_64, signed with the local Apple Development identity, 3 min). `launchPackagedDesktop` with `PI_APP_TEST_RELEASE_DIR` launched it under Rosetta: main `process.arch` `"x64"`, a utility process loaded the universal addon from `app.asar.unpacked`, 1.1 min.                                                |
| 10  | x64 packaging and node-pty                         | Trap. By default electron-builder ran `@electron/rebuild` for x64 and replaced the shared `node_modules/node-pty/build/Release/pty.node` with an x86_64 build, which would break later arm64 dev and test runs. With `-c.npmRebuild=false` it left `node_modules` unchanged. The x64 app then loads node-pty from its `prebuilds/darwin-x64` (node-pty tries `build/Release` first, then `prebuilds/<platform>-<arch>`).     |
| 11  | napi code in an rlib                               | Trap. With `crate-type = ["cdylib", "rlib"]` and napi always on, `cargo test` fails to link (undefined `_napi_*` symbols). With napi, napi-derive and getrandom optional behind a feature `node`, and `napi_build::setup()` only when `CARGO_FEATURE_NODE` is set, `cargo test` passed and `cargo build --release --features node --lib` gave a working addon.                                                               |
| 12  | The napi class shape                               | Holds. A `#[napi]` struct with `#[napi(constructor)] fn new(config: String)` and `#[napi] fn handle(&mut self, input: String) -> String` worked from Electron's Node: `new Bridge("cfg")`, then `handle` kept state between calls.                                                                                                                                                                                           |

## Decisions

### 1. The crate

`crates/pi-remote-node`, added to the root `Cargo.toml` workspace members.

- `[lib] crate-type = ["cdylib", "rlib"]`. The rlib lets integration tests use the bridge.
- `[features] node = ["dep:napi", "dep:napi-derive", "dep:getrandom"]`. Only the addon build turns it on (spike 11). `pnpm check:rust` runs without it.
- Dependencies: `pi-remote-protocol` (path), `ed25519-dalek = "3"`, `sha2 = "0.11"`, `serde` (derive), `serde_json`, `data-encoding = "2"`, `typeshare = "=1.0.5"`; optional `napi = { version = "=3.17.0", default-features = false, features = ["napi4"] }`, `napi-derive = "=3.8.0"`, `getrandom = "0.3"`. Build dependency `napi-build = "=2.7.0"`. Dev dependencies `typeshare-core = "=1.13.4"` and `tungstenite = { version = "0.30", default-features = false, features = ["handshake"] }` (the test phone uses plain `ws://` only).
- `build.rs`: `if std::env::var_os("CARGO_FEATURE_NODE").is_some() { napi_build::setup(); }`.
- Files: `src/lib.rs`, `src/io.rs` (Decision 2), `src/bridge.rs` (Decisions 3 and 4), `src/node.rs` (Decision 5, `#[cfg(feature = "node")]`), `examples/test_phone.rs` (Decision 12), `tests/bridge.rs`, `tests/generated.rs`, `generated/pi-remote-node.ts`.
- `.prettierignore` gets `/crates/pi-remote-node/generated/`, and `eslint.config.mjs` ignores `crates/pi-remote-node/generated/**`, as for the protocol crate.

### 2. The JSON interface between Rust and the JS shell

All types are in `src/io.rs`, marked `#[typeshare]`, with `#[serde(tag = "type", content = "content", rename_all = "snake_case")]` on the enums, like the protocol envelope. Bytes travel as unpadded base64url text. Numbers are `u32` or `u16` (typeshare has no `u64`).

```rust
pub struct BridgeConfig {
    pub relay_url: String,
    pub noise_key: String,        // base64url, 32-byte X25519 private key
    pub relay_key: String,        // base64url, 32-byte Ed25519 seed
    pub registry: Option<String>, // DeviceRegistry JSON; None = empty
}

pub enum RelayStatus { Connecting, Connected, Reconnecting }

pub enum BridgeInput {
    Start,
    Opened { conn: u32 },
    Text { conn: u32, text: String },
    Binary { conn: u32, bytes: String },
    Closed { conn: u32, code: u16 },
    Timer { id: u32 },
    Resume,
    Send { message: String },     // JSON of a pi_remote_protocol::Message
    CreatePairing,
}

pub enum BridgeOutput {
    Connect { conn: u32, url: String },
    SendText { conn: u32, text: String },
    SendBinary { conn: u32, bytes: String },
    Close { conn: u32 },
    Timer { id: u32, ms: u32 },
    Status { status: RelayStatus },
    Phone { connected: bool },
    Received { message: String }, // JSON of the decrypted Message
    Registry { registry: String },
    Pairing { payload: String },  // "PIR:..." text
}
```

The first five outputs are for the shell. The last five go to main unchanged. `Message` stays a JSON string here, so the generated file needs no types from another crate. Main types it with `Message` from `crates/pi-remote-protocol/generated/pi-remote-protocol.ts`; the bridge only emits JSON that decoded as `Message`.

`tests/generated.rs` copies `crates/pi-remote-protocol/tests/generated.rs`: it parses `src/io.rs`, generates TypeScript only, checks that it declares `BridgeConfig`, `BridgeInput`, `BridgeOutput` and `RelayStatus`, and compares it with `generated/pi-remote-node.ts`. `PI_REMOTE_UPDATE_GENERATED=1` rewrites the file.

### 3. The bridge state machine

`src/bridge.rs`:

```rust
pub trait Env {
    fn now_ms(&mut self) -> u64;
    fn random(&mut self, out: &mut [u8]);
}
pub struct Bridge { .. }
impl Bridge {
    pub fn new(config: BridgeConfig) -> Result<Bridge, ConfigError>; // bad base64, key length or registry JSON
    pub fn handle(&mut self, input: BridgeInput, env: &mut dyn Env) -> Vec<BridgeOutput>;
}
```

Constants: `PING_MS = 5000`, `SILENT_TICKS = 3`, `RETRY_BASE_MS = 1000`, `RETRY_CAP_MS = 30000`, `PAIRING_TTL_MS = 300_000`.

Identity: the Noise key pair is `StaticKeypair::from_private`. The relay key is `ed25519_dalek::SigningKey::from_bytes(seed)`. Room id = `BASE64URL_NOPAD` of `Sha256(verifying key bytes)`. Socket URL = relay URL with trailing `/` removed, plus `/v1/rooms/<room id>/desktop`.

State: `conn` (counter of sockets), `live` (the current socket is in use), `opened`, `authed` (got `ready`), `ever_connected`, `failures`, `silent` (heartbeat ticks since the last message), `heartbeat_timer` and `retry_timer` (ids of the timers that count; any other id is stale), `status` (last reported), `registry`, `session: Option<Session>`, `phone_live`.

Inputs:

- `Start`: connect (below). A second `Start` does nothing.
- connect: `conn += 1`, `live = true`, `opened = authed = false`, `silent = 0`, cancel the retry timer, emit `Connect { conn, url }`, start the heartbeat timer (`Timer { id, ms: 5000 }`), and report `Connecting` before the first `ready` or `Reconnecting` after it.
- Any socket input whose `conn` is not the current one, or arrives while `live` is false, is ignored.
- `Opened`: `opened = true`, `silent = 0`, emit `SendText "ping"`.
- `Text`: `silent = 0`. Parse JSON; text that is not JSON (`pong`) is ignored. `challenge` -> emit `SendText` of `{"type":"auth","key":"<base64url public key>","signature":"<base64url signature>"}`. `ready` -> `authed = true`, `ever_connected = true`, `failures = 0`, report `Connected`, drop the session. `phone-joined` and `phone-left` -> drop the session.
- `Binary`: `silent = 0`. Ignored before `ready`. No session -> `respond(&noise, SUPPORTED_VERSIONS, &mut registry, env.now_ms(), seed, bytes)` with a fresh 32-byte seed from `env.random`. Send the reply if there is one; keep the session of an `Accepted`, with `phone_live = false`. Session present -> `decrypt`: on success, if `!phone_live`, set it and emit `Phone { connected: true }`; then emit `Received` with the message JSON. On failure drop the session.
- drop the session: `session = None`; if `phone_live`, set it false and emit `Phone { connected: false }`.
- `Closed`: lost (below).
- lost: `live = false`, drop the session, `failures += 1`, report `Reconnecting` if `ever_connected` else `Connecting`, and start the retry timer with the delay of Decision 4.
- `Timer`: the retry timer -> connect. The heartbeat timer, while `live` -> `silent += 1`; if `silent >= 3`, emit `Close { conn }` and lost; else emit `SendText "ping"` when `opened`, and start the next heartbeat timer.
- `Resume`: ignored before `Start`. `failures = 0`. If `live`, emit `Close { conn }` and drop the session. Then connect.
- `Send`: when `phone_live`, parse the JSON as `Message` and emit `SendBinary` of `session.encrypt`. Otherwise, or on a parse error or `TooLarge`, emit nothing.
- `CreatePairing`: 16 random bytes as `PairingSecret`, `registry.add_pairing(secret, now + 300_000)`, emit `Pairing` with `PairingPayload { relay_url, room_id, desktop_key: noise public, secret }.encode()`.
- After every input, emit `Registry` with the registry JSON when it differs from the JSON last emitted (or given in the config).
- A `Status` output is emitted only when the status changes.

### 4. Backoff and silence

- Delay before attempt n (n = `failures`): `cap = min(1000 << (n - 1), 30000)`, `half = cap / 2`, `delay = half + r % (half + 1)`, where `r` is a little-endian `u32` from 4 bytes of `env.random`. This is the phone core's formula (`crates/pi-remote-core/src/connection.rs`).
- `failures` goes back to 0 on `ready` and on `Resume`.
- Silence: the heartbeat timer starts at connect, not at open. So a socket that hangs in CONNECTING (spike 4) or goes silent is dropped after three 5-second ticks without a message. The relay answers every `ping` with `pong`, so a live socket never reaches three.
- Every close code gets the same backoff. A desktop gets 4409 on its current socket only when another pi-gui with the same identity takes the room, which needs the same profile in two running apps; that case is left out.

### 5. The napi binding

`src/node.rs`, only with the feature `node`:

```rust
#[napi(js_name = "Bridge")]
pub struct NodeBridge { inner: crate::Bridge }

#[napi]
impl NodeBridge {
    #[napi(constructor)]
    pub fn new(config: String) -> napi::Result<Self>;   // JSON of BridgeConfig
    #[napi]
    pub fn handle(&mut self, input: String) -> napi::Result<String>; // JSON of BridgeInput -> JSON array of BridgeOutput
}
```

Its `Env` uses `SystemTime::now()` in Unix milliseconds and `getrandom::fill`. A JSON or config error becomes a JS exception. This is the whole napi surface.

### 6. The utility process entry

`apps/desktop/electron/remote/bridge-entry.ts`, built by electron-vite as a new main input `"remote-bridge"` into `out/main/remote-bridge.js`.

- It loads the addon with `require(path.join(__dirname, "..", "native", "pi_remote_node.node"))`. In the packaged app, Electron serves this path from `app.asar.unpacked` (spike 9, and spike (b) of the foundation).
- Messages from main (`process.parentPort`): `{ type: "start", config: BridgeConfig }` and `{ type: "input", input: BridgeInput }`. On `start` it makes `new Bridge(JSON.stringify(config))` and runs `{ type: "start" }`.
- run(input): `JSON.parse(bridge.handle(JSON.stringify(input)))`, then for each output:
  - `connect`: `new WebSocket(url)` with `binaryType = "arraybuffer"`. `open` -> run `opened`. `message` -> run `text` for a string, else `binary` with `Buffer.from(data).toString("base64url")`. `close` -> run `closed` with the event's code. `error` -> run `closed` with code 1006 (spike 3). Each socket reports at most one `closed`.
  - `send_text` and `send_binary`: send on that `conn`'s socket when it is open, else drop. Binary is `Buffer.from(bytes, "base64url")`.
  - `close`: `socket.close(1000)` on that `conn`'s socket, and forget it.
  - `timer`: `setTimeout(() => run({ type: "timer", content: { id } }), ms)`.
  - `status`, `phone`, `received`, `registry`, `pairing`: `process.parentPort.postMessage(output)`.
- An exception from `handle` is a bug: log it and `process.exit(1)`, so main shows the crash.
- Types: `BridgeConfig`, `BridgeInput` and `BridgeOutput` come only from `crates/pi-remote-node/generated/pi-remote-node.ts`. The message union between main and the entry lives in `apps/desktop/electron/remote/bridge-messages.ts` and is built from those types.

### 7. The desktop identity

`apps/desktop/electron/remote/remote-identity.ts`, used only by main.

- File: `<userData>/remote-identity`. Content: `safeStorage.encryptString(JSON.stringify({ version: 1, noiseKey, relayKey }))`, each key 32 bytes from `crypto.randomBytes`, as unpadded base64url. Written once, with the repository's atomic writer, the first time phone access starts.
- Load: `safeStorage.decryptString`, then check `version === 1` and both keys decode to 32 bytes. If `safeStorage.isEncryptionAvailable()` is false, or the file does not decrypt or check, main does not start the bridge, shows "Stopped unexpectedly", logs the reason and leaves the file unchanged.
- The keys reach the bridge only in the `start` message. They never reach the renderer.
- Test mode: main calls `app.commandLine.appendSwitch("use-mock-keychain")` before `ready` when `PI_APP_TEST_MODE` is set (spikes 6 and 7). So no test touches the real Keychain or makes a prompt, and the code path stays `safeStorage`. Outside test mode this line does nothing.
- Choice: `safeStorage` in main, not Keychain access from Rust. `safeStorage` is built into Electron, adds no native dependency, keeps the addon free of I/O, and has the mock switch for tests. With Rust Keychain items, the item ACL would belong to the Electron Helper binary, and tests would leave items behind.

### 8. Phone access setting, status and Settings row

- ui-state gets two optional fields: `phoneAccessEnabled?: boolean` and `remoteRelayUrl?: string`. Both join the decoder's known keys, with type checks. Missing means off and `wss://pi-relay.kirsteins.me`. No version bump: the other recent optional fields were added the same way.
- `DesktopAppState` gets `phoneAccess?: { enabled: boolean; status: PhoneAccessStatus }`, with `PhoneAccessStatus = "off" | "connecting" | "connected" | "reconnecting" | "stopped"`. It is set only on macOS, so the row does not show elsewhere.
- IPC: channel `pi-gui:set-phone-access-enabled`, method `setPhoneAccessEnabled(enabled: boolean): Promise<DesktopAppState>`. Request validation rejects anything that is not a boolean (in `request-validation.ts`, tested in `ipc-request-validation.spec.ts`). The store saves with `flushNow({ uiStateOnly: true })`, like `setBundledMcpServerEnabled`. The renderer calls it through the action helper.
- Row: in `SettingsGeneralSection`, title "Phone access", control `SettingsSwitch` with the label "Phone access", description "Status: <status text>". Status texts: Off, Connecting, Connected to relay, Reconnecting, Stopped unexpectedly. Keys go into `en.ts` and `zh-CN.ts`. The section's search keywords get "phone", "remote" and "relay".

### 9. The main-side owner

`apps/desktop/electron/remote/remote-bridge-owner.ts`, class `RemoteBridgeOwner`, made in `main.ts`. `apps/desktop/electron/remote/bridge-process.ts` forks `join(__dirname, "remote-bridge.js")` with `serviceName: "pi-gui remote bridge"` and `stdio: "inherit"`, like `hub-process.ts`.

- It follows the store's `phoneAccessEnabled` and `remoteRelayUrl`. Switch on (or on at launch): load or make the identity, fork, post `start` with the config and the registry it holds, status `connecting`. Switch off: mark the stop as expected, kill the process, status `off`, phone not connected.
- Process exit that was not expected: status `stopped`, phone not connected, no restart. The next switch on starts a new process.
- From the bridge: `status` sets the status. `phone` sets the phone flag. `registry` replaces the registry JSON it holds in memory. `pairing` resolves the waiting `createPairing()`. `received`: when the message is `subscribe`, post `send` with `{"type":"state_snapshot","content":{"seq":1,"projects":[],"threads":[]}}`; other messages are ignored.
- `powerMonitor.on("resume")` -> when the process runs, post `{ type: "input", input: { type: "resume" } }`. Suspend is not forwarded: resume alone is enough, because a new connection replaces whatever the sleep left.
- `createPairing(): Promise<string>` posts `create_pairing` and resolves with the payload. It rejects when the bridge is not running. Only the test hook calls it in this change. TASK-360.6 calls it from the pairing UI.
- The status goes into `DesktopAppState.phoneAccess` through the store, so the existing state push carries it.
- Not on macOS: the owner never starts the bridge.
- `docs/architecture.md` gets a row "Remote bridge" in the owners table: owns the bridge process, the identity file and the status; receives the store's phone access setting; the renderer gets only the switch and the status.

### 10. Building and packaging the addon

- `apps/desktop/scripts/build-remote-addon.mjs`: outside macOS it prints that it skips and exits 0. On macOS it puts `~/.cargo/bin` first on `PATH`, runs `rustup target add aarch64-apple-darwin x86_64-apple-darwin` (fast when present), runs `cargo build --locked --release -p pi-remote-node --features node --lib --target <t>` for both targets, and writes `lipo -create` of the two `libpi_remote_node.dylib` files to `apps/desktop/out/native/pi_remote_node.node`. It fails with a clear message when `cargo` is missing.
- `apps/desktop/package.json`: script `"build:remote-addon": "node scripts/build-remote-addon.mjs"`; `build` and `preview` run it after `build:notification-helper`. `scripts/dev.mjs` runs it after `build:bundled-tools`.
- electron-vite builds `out/main` with `emptyOutDir`, so `out/native` stays. The existing `files: out/**/*` and `asarUnpack: "**/*.node"` put the addon in `app.asar.unpacked/out/native/`. `electron-builder.yml` does not change.
- `apps/desktop/scripts/check-packaged-remote-bridge.mjs`: runs `pnpm --filter @pi-gui/desktop run build`, checks `lipo -archs` of the addon is exactly `x86_64 arm64` in any order, then `electron-builder --mac --arm64 --dir --publish never -c.directories.output=release-remote-arm64` and `electron-builder --mac --x64 --dir --publish never -c.npmRebuild=false -c.directories.output=release-remote-x64` in `apps/desktop` (spike 10), then runs `apps/desktop/tests/production/packaged-remote-bridge.spec.ts` once per folder with `PI_APP_TEST_MODE=background`, `PI_APP_TEST_RELEASE_DIR` and `PI_APP_TEST_EXPECTED_ARCH` (`arm64` or `x64`). It exits non-zero on the first failure. Both folders match the gitignored `/apps/desktop/release-*/`.
- The packaged spec starts a local relay, writes a ui-state with `remoteRelayUrl` into a new profile, launches the packaged app, checks main's `process.arch`, reads `entryPath` and `addonPath` from the `remoteBridge()` test hook and checks that both lie inside the app bundle, turns the switch on in Settings and waits for "Connected to relay".

### 11. Test hooks

Added to `__PI_APP_TEST_HOOKS`, which exists only in test mode:

- `remoteBridge()`: `{ pid?: number; status: PhoneAccessStatus; phoneConnected: boolean; relayUrl: string; entryPath: string; addonPath: string }`. `relayUrl` is the URL main would put in the bridge config now: the saved `remoteRelayUrl`, or `wss://pi-relay.kirsteins.me` when none is saved. Reading it starts nothing, so the default check never connects to the hosted relay.
- `remoteIdentity()`: the decrypted `{ noiseKey, relayKey }`, or undefined before the file exists. Tests derive the room id from `relayKey` with `node:crypto` (Ed25519 from the seed, SHA-256 of the raw public key, base64url).
- `createRemotePairing()`: `RemoteBridgeOwner.createPairing()`.
- `simulateResume()`: calls the same function that the `powerMonitor` `resume` listener calls.

### 12. Test tools

- `apps/relay/test/wrangler-dev.mjs`: `startRelay({ port, persistDir } = {})`. With both given it uses that port and state folder, so a test can stop the relay with `stop({ keep: true })` and start it again in place. It also returns the process group id, so a test can send SIGSTOP and SIGCONT to `-pgid`.
- Presence: tests watch the room with `connectPhone` from `apps/relay/scripts/relay-client.mjs` and close it before the Rust test phone runs, because a room holds one phone and the two use different phone ids.
- `crates/pi-remote-node/examples/test_phone.rs`: `test_phone --payload <PIR:...> --key <64 hex chars> --phone-id <22 chars> [--pair] [--timeout-ms <ms>]` (default 30000). It connects to `<relay URL>/v1/rooms/<room id>/phone/<phone id>` with tungstenite over `ws://`, sends `ping` at once and every 5 s, waits for `{"type":"presence","desktop":"online"}` (it keeps waiting through `offline`), runs `initiate` with the secret only with `--pair`, sends `subscribe` as its first frame, and waits for a frame that decrypts to `state_snapshot`. Then it prints `PHONE_OK <snapshot JSON>` and exits 0. Any refusal, error or timeout prints `PHONE_FAIL <reason>` and exits 1. Tests build it once with `cargo build --locked --release -p pi-remote-node --example test_phone` (with `~/.cargo/bin` on `PATH`) and run `target/release/examples/test_phone`.
- `apps/desktop/tests/core/remote-bridge.spec.ts` holds the six desktop scenarios. Each launches the app with a new profile whose ui-state sets `remoteRelayUrl` to the local relay, except the first two launches of the on and off scenario, which check the default. The crash scenario uses `seedScriptedModelAgentDir` for the thread.

## Review bar

What the checks prove:

- Bridge logic and state with a fixed clock and fixed randomness: the socket URL and room id, the auth signature, heartbeats, status changes, every backoff delay, the silence drop while open and while connecting, wake, stale socket events, the handshake reply, "connected only after the first frame decrypts" against a replayed first message, encryption to the phone, pairing payload, secret expiry and registry reports.
- The generated TypeScript matches the Rust types.
- On the real Electron surface with a real local relay: phone access is off for new and older profiles; the bridge process exists only while the switch is on and is a utility process; the relay connection ends when the switch goes off; the switch and identity survive a restart and the room stays the same; the identity file is `safeStorage` output with no plaintext keys; a Rust phone pairs, reconnects and gets an encrypted answer from main; the desktop reconnects after a frozen relay, a restarted relay and a simulated wake; a killed bridge shows "Stopped unexpectedly", does not restart, does not stop a thread from working, and the switch recovers it with the same room and registry.
- The renderer's only new input is a validated boolean, and the architecture checks and guards pass.
- Packaged arm64 and x64 apps load the universal addon in the bridge process and connect to a local relay.

What they leave out (accepted risks):

- A real connection to the hosted relay with the default URL. The default value itself is checked through the test hook.
- Real sleep and wake. The test hook calls the same handler as the `powerMonitor` listener; the one-line listener itself is not run by a test.
- The real Keychain. Tests run with `--use-mock-keychain`. Spike 5 proved the real Keychain path once.
- `wss://`, TLS and the hosted relay. Tests use `ws://` on the local relay. The foundation spike (e) proved `wss://` with the hosted relay, and Node's `WebSocket` supports `wss://` natively.
- The x64 app runs under Rosetta on Apple silicon, not on an Intel Mac. The x64 package and smoke test exist only because acceptance criterion 3 of TASK-360.4 asks for them; release artifacts stay arm64.
- The look of the Settings row, beyond its texts and switch.
- Windows and Linux, signed and notarized releases, and an x64 release artifact.
- The content of the placeholder snapshot, which TASK-360.5 replaces.

## Risks / Trade-offs

- Every macOS desktop build, dev or release, builds the addon and needs Rust with two targets. The user confirmed this on 2026-12-15. The build script adds missing targets and fails clearly without `cargo`; outside macOS it skips. `apps/desktop/README.md` lists the prerequisite. No CI workflow changes: the macOS jobs that build the desktop (`ci.yml` push run, `release.yml`, `desktop-core-trend.yml`) run on `macos-latest`, whose image ships rustup. The Linux and Windows jobs skip the addon.
- Dev builds and the release app share the Keychain item `pi Safe Storage`. A developer who runs both against one profile sees one Keychain prompt in the second app ("Always Allow" ends it). Users who run only the release app never see it.
- An older pi-gui build refuses a ui-state that has the two new fields (unsupported field), as with other recent fields. The user must not go back to an older build after turning phone access on.
- The device registry lives only in main's memory. A paired phone is refused after an app restart until TASK-360.6 saves the registry. No released phone exists before TASK-360.6, so nobody is affected.
- Two running apps with the same profile would take turns replacing each other at the relay. pi-gui runs one instance per profile, so this is left out.

## What TASK-360.6 and TASK-360.5 extend

- TASK-360.6: calls `createPairing()` from a pairing UI, saves and loads the registry JSON (the bridge already reports it and accepts it at start), adds revoke as a new `BridgeInput`, adds relay URL editing, and grows the row into a section.
- TASK-360.5: replaces the placeholder answer in `RemoteBridgeOwner` with the projection and command handling, using `received` and `send`.

## Size

12 scenarios, so one change. Each Electron scenario needs the bridge, the owner and the local relay together, so smaller slices would not ship anything usable alone.
