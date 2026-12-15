## Context

TASK-360.4 gave the desktop a Rust bridge (`crates/pi-remote-node`) in a utility process and a Settings row with a phone access switch. TASK-360.5 gave the paired phone the phone API (`desktop-remote-api`). Today:

- `respond()` in `crates/pi-remote-protocol/src/handshake.rs` adds a phone with a valid pairing secret to the registry's known keys and opens a session. The bridge then hands its messages to main. So a phone gets access with no question to the user.
- `RemoteBridgeOwner` keeps the registry JSON only in memory (`registry` field), so paired phones are lost at every restart.
- Pairing is reachable only through a test hook. There is no QR code, no prompt, no Revoke, and no relay URL editing.

The user split this task on 2026-12-15. This change touches the desktop (main, preload, renderer and the bridge crate `pi-remote-node`) and the protocol crate only. The relay handover (admit and drop on the relay, the phone id derived from the secret, the phone core sending its name, the "relay out of date" warning and the hosted redeploy) is TASK-360.17.

## Goals / Non-Goals

**Goals:** all 8 acceptance criteria of TASK-360.6, with the relay limit below for criterion 5. Every flow is proven on the real Electron surface with a local relay and the Rust test phone.

**Non-Goals:** any change under `apps/relay/` or `crates/pi-remote-core/`, any deploy, several phones per desktop.

## The relay limit (accepted by the user, 2026-12-15)

The relay holds one phone socket per room and refuses a phone with another phone id with 4403 while one is connected. This change does not touch the relay, so:

- **A new phone reaches the relay only while the old phone is offline.** Criterion 5 holds for that case: allowing the new phone revokes the old one in the same step.
- **Revoke cuts the phone off in the bridge at once.** From the click on, main gets nothing from it and sends nothing to it, and every later handshake of its key is refused. The relay does not close the phone's socket. To make a phone notice at once, the bridge closes its own relay connection and connects again (Decision 5). The relay then sends the phone `desktop online`, the phone starts a new handshake, and it is refused. The phone core (`crates/pi-remote-core`, `on_reply` with stored credentials) then goes to `revoked`, deletes its credentials and closes its socket. A phone that does not cooperate keeps its socket, and so the room's phone slot, until it disconnects or stops sending pings (15 seconds).

TASK-360.17 removes both limits on the relay side.

## Decisions

### 1. The phone name travels in `Hello`

- In `crates/pi-remote-protocol/src/envelope.rs`, `Hello` gets `#[serde(default, skip_serializing_if = "Option::is_none")] pub name: Option<String>`. A `Hello` without a name serializes to the same JSON as before. The README already says `Hello` "may only gain optional fields". An old desktop's `Hello` type reads a new `Hello` with a name, because serde ignores unknown fields (spike 3).
- In `handshake.rs`, add `pub fn initiate_with_name(keypair, desktop, versions, pairing_secret: Option<&PairingSecret>, name: Option<&str>, seed: [u8; 32]) -> Result<(Initiator, Vec<u8>), InitiatorError>`. `initiate` keeps its signature and calls it with `None`. So `crates/pi-remote-core` needs no change. Export it from `lib.rs`.
- `Accepted` gets `pub name: Option<String>`, the name exactly as the phone sent it. The crate does not clean it; the desktop does (Decision 6).
- `DeviceRegistry` gets `pub fn known_devices(&self) -> Vec<PublicKey>`, used by the bridge to revoke every other phone on confirm.
- Regenerate the TypeScript and Swift files (`PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`). In `README.md`, the handshake section names `name`, and the threat model says the name is in the first message, which has no forward secrecy against a later theft of the desktop key.

### 2. The confirmation gate lives in the Rust bridge, saved with the registry

The rule: a newly paired phone's messages never reach main, so they never reach the phone API, and main projects nothing to it until the user confirms. Declining revokes it. A restart never makes an unconfirmed key trusted.

The gate lives in the bridge (`crates/pi-remote-node/src/bridge.rs`), not in main. The bridge is the only place that sees decrypted frames. Holding them there means main code cannot leak them by mistake. The pending phone is saved in the same JSON as the registry (`SavedPhones`, Decision 3), in one atomic file write. So the registry and the pending record cannot disagree after a crash, and a bridge started from that JSON holds the phone in the same way.

The registry in the protocol crate is not given an "awaiting" state. `respond()` still adds the key to `known` and opens a session. Giving the registry an awaiting state would change what `respond()` reports for a reconnecting phone, which the phone core's tests check through `respond()` as their fake desktop. That would mean changing `crates/pi-remote-core`, which the user ruled out. The bridge's `awaiting` record overrides `known`. The only way to drop the record is through the bridge, or by hand-editing the user's own profile.

### 3. Bridge types (`crates/pi-remote-node/src/io.rs` and `bridge.rs`)

In `io.rs` (all `#[typeshare]` except where noted):

```rust
pub struct BridgeConfig {
    pub relay_url: String,
    pub noise_key: String,
    pub relay_key: String,
    /// The bridge's saved phones (`SavedPhones`) as JSON. None means none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub saved: Option<String>,
    /// How long a pairing secret is valid. None means 300000.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pairing_ttl_ms: Option<u32>,
}

pub enum RelayStatus { Connecting, Connected, Reconnecting, Unreachable }

/// A paired phone, or one that awaits confirmation. `key` is its Noise public key, unpadded base64url.
pub struct PhoneRecord {
    pub key: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[typeshare(serialized_as = "number")]
    pub paired_at_ms: u64,
    #[typeshare(serialized_as = "number")]
    pub last_seen_ms: u64,
}

// BridgeInput gains:
    Confirm { device: String },
    Revoke { device: String },

// BridgeOutput: `Registry { registry }` becomes `Saved { saved: String }` (the JSON of `SavedPhones`),
// and `Pairing { payload }` becomes `Pairing { payload: String, expires_in_ms: u32 }`.
```

In `bridge.rs`, not typeshare because it holds the registry, and exported from `lib.rs`:

```rust
#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
pub struct SavedPhones {
    #[serde(default)]
    pub registry: DeviceRegistry,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub phone: Option<PhoneRecord>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub awaiting: Option<PhoneRecord>,
}
```

`Bridge` replaces its `registry` and `reported_registry` fields with `saved: SavedPhones` and `reported_saved: String`. It emits `Saved` after any input that changes the JSON, the same way it emits `Registry` today. It also gets `session_device: Option<PublicKey>`, `session_decrypted: bool` and `held: Option<Message>`.

Spike 4 shows typeshare 1.13.4 writes `u64` fields with `serialized_as = "number"` as TypeScript `number`. Milliseconds since 1970 stay below 2^53.

### 4. Pairing, holding and confirming

- `CreatePairing`: as today, with the TTL `config.pairing_ttl_ms.unwrap_or(300_000)`. The output is `Pairing { payload, expires_in_ms: ttl }`. Earlier unused secrets stay valid until they expire, and each still needs the user's confirmation.
- A handshake with `paired == true`: if another phone awaits, revoke that phone's key first. Then set `awaiting = PhoneRecord { key, name: clean_name(accepted.name), paired_at_ms: now, last_seen_ms: now }`. Set `session_device` from `Accepted::device` for every accepted handshake.
- A decrypted frame whose `session_device` is the awaiting key: if it is `Message::Subscribe`, set `held = Some(message)`; drop anything else. Report nothing. `Send` from main encrypts only while `phone_live`, and an awaiting phone never makes `phone_live` true.
- `Confirm { device }`: if `device` is not the awaiting key, do nothing. Otherwise revoke every key from `registry.known_devices()` that is not `device`. Set `phone = awaiting` with `last_seen_ms = now`, and set `awaiting = None`. If `session_device` is `device`, `session_decrypted` is true and the session is open, set `phone_live = true`, output `Phone { connected: true }`, then `Received` for `held.take()` if any. If the revoked old phone holds the session, treat it as in Decision 5.
- `drop_session` also clears `session_device`, `session_decrypted` and `held`.

### 5. Revoke, decline and the reconnect

- `Revoke { device }`: if `device` is not 32 bytes of base64url, do nothing. Otherwise call `registry.revoke(&key)`, clear `phone` or `awaiting` when it is that key, and save. Decline in the UI is the same input.
- If `session_device` is that key, output `Close { conn }`, call `drop_session` (which reports `Phone { connected: false }` when the phone was live), and call `connect()`. This is the same sequence as `Resume` today, so the status shows Reconnecting for about a second and then Connected.
- Why reconnect: the relay forwards no control message from the desktop, and the protocol has no "revoked" message the phone core understands. A new desktop authentication makes the relay send the phone `desktop online`. Both the phone core and the test phone answer that with a new handshake, which `respond()` refuses because the key is revoked.

### 6. Name cleaning

`fn clean_name(raw: Option<String>) -> Option<String>` in `bridge.rs`: drop every `char` for which `char::is_control()` is true, trim white space at both ends, keep the first 64 `char`s, trim the end again, and return `None` when the result is empty. The renderer shows "Unnamed phone" for `None`. The renderer renders the name as React text, never as HTML.

### 7. Last seen

Last seen is set when the paired phone's session starts (the `Phone { connected: true }` report, and the confirm) and when it ends (`Phone { connected: false }`). Each change is saved, so at most two writes per phone session. While the phone is connected, Settings shows "Connected" instead of the time. Frames in between do not update it, so a long session writes nothing.

### 8. Unreachable relay

`waiting_status()` returns `Reconnecting` when a connection reached `ready` since the bridge started, else `Unreachable` once two connections have failed before any `ready` (a counter `failed_before_ready` that `Resume` does not reset, review fix rounds 1 and 2), else `Connecting`. A refused port gives Unreachable after about 1 second. A host that accepts but never answers gives Unreachable after two silent 15-second timeouts. Once a connection reaches `ready`, the bridge reports Connected and never reports Unreachable again in that run. A later loss shows Reconnecting, as the existing reconnect scenario requires. Main maps `unreachable` to the new `PhoneAccessStatus` `"unreachable"`, shown as "Can't reach the relay. Check the relay URL."

### 9. Saved phones file and the owner (main)

- New `apps/desktop/electron/remote/remote-phones-file.ts`:
  - `remotePhonesPath(userDataDir)` returns `join(userDataDir, "remote-phones.json")`.
  - `decodeRemotePhonesFile(value: unknown): RemotePhonesFile` throws unless: `version === 1`, `saved` is a plain object, `saved.registry` is a plain object, and `saved.phone` and `saved.awaiting` are absent or valid `PhoneRecord`s. A valid record has `key` matching `/^[A-Za-z0-9_-]{43}$/`, `name` absent or a string of at most 64 characters, and `paired_at_ms` and `last_seen_ms` as non-negative safe integers.
  - `readRemotePhones(userDataDir): Promise<RemotePhonesFile | undefined>` reads only `remote-phones.json`, never the `.bak` file (review fix round 1: a backup holds the state before the last write, so it can bring back a revoked phone). A missing file gives `undefined`. A file that does not parse, or fails the validator, throws.
  - The validator checks the registry by the rules Rust's `DeviceRegistry` deserializes with, and counts name length in code points (review fix round 1).
  - `writeRemotePhones(userDataDir, file)` first calls `readRemotePhones`, which throws when the existing file does not read or check, and then writes with `writeFileAtomic` from `@pi-gui/catalogs/node/atomic-write`. It keeps no `.bak` file (review fix round 2: `writeFileAtomicQueued` reads the backup, which the reader ignores, so a bad stale backup blocked every save). The owner's `saveQueue` is the only writer and serializes the writes.
  - `RemotePhonesFile` is `{ version: 1; saved: { registry: Record<string, unknown>; phone?: PhoneRecord; awaiting?: PhoneRecord } }`, with `PhoneRecord` imported from the generated bridge types.
  - The atomic writer already refuses to replace a corrupt file that it cannot recover (`Cannot overwrite invalid saved data`). This decoder adds the shape check.
- `RemoteBridgeOwner`:
  - It gets the options `loadPhones(userDataDir)`, `savePhones(userDataDir, file)`, `setPhones(phones: { phone?: PhoneRecord; awaiting?: PhoneRecord; connected: boolean } | undefined)` and `pairingTtlMs?: number`.
  - It drops its in-memory `registry` field.
  - `start()` loads the identity, then the phones. When `loadPhones` throws, it logs the error, sets `stopped = true`, sets the status `"unreadable"` and starts nothing. Otherwise it posts `saved: JSON.stringify(file.saved)` (or none) and `pairing_ttl_ms`, and calls `setPhones` with the loaded records.
  - On `saved`: parse it, wrap it as `{ version: 1, saved }`, run `decodeRemotePhonesFile`, and queue `savePhones`. Only after the write resolves does it call `setPhones`. So the UI never shows a change that is not on disk. A write failure is logged, and the UI keeps the old value.
  - `setPhones(undefined)` runs on stop, crash and dispose.
- `RemoteBridgeOwner` keeps `runningRelayUrl`. In `sync()`, while enabled and a child runs, a different `settings().relayUrl` stops the child without setting the status `"off"` and starts a new one.
- New methods: `createPairing(): Promise<{ payload: string; expiresInMs: number }>`, `confirmPhone(key)` and `revokePhone(key)`, which post the inputs. The test hook `createRemotePairing` keeps returning the payload string.
- In `main.ts`, `pairingTtlMs` comes from `PI_APP_TEST_PAIRING_TTL_MS` (a positive integer) only when the app runs in test mode, and is otherwise `undefined`.

### 10. State, IPC and validation

- `apps/desktop/contracts/desktop-state.ts`:
  - `PhoneAccessStatus` adds `"unreachable" | "unreadable"`.
  - `PhoneAccessState` adds `relayUrl: string`, `phone?: PairedPhoneState` and `awaiting?: AwaitingPhoneState`, with `PairedPhoneState { key; name?; pairedAt: number; lastSeen: number; connected: boolean }` and `AwaitingPhoneState { key; name? }`.
  - `phone` and `awaiting` are present only while the bridge runs.
  - Add `PhonePairingCode { payload: string; expiresAt: number }`.
- IPC channels in `contracts/ipc.ts`, preload methods, and handlers in `register-desktop-ipc.ts`:
  - `createPhonePairing: "pi-gui:create-phone-pairing"`: `createPhonePairing(): Promise<PhonePairingCode>`, with `expiresAt = Date.now() + expiresInMs` in main. Only the calling window gets the payload; it is never in the state push.
  - `confirmPhone: "pi-gui:confirm-phone"`: `confirmPhone(key: string): Promise<void>`.
  - `revokePhone: "pi-gui:revoke-phone"`: `revokePhone(key: string): Promise<void>`.
  - `setRemoteRelayUrl: "pi-gui:set-remote-relay-url"`: `setRemoteRelayUrl(url: string): Promise<DesktopAppState>`.
- `request-validation.ts`:
  - `expectPhoneKey(value)` returns the string when it matches `/^[A-Za-z0-9_-]{43}$/`, and otherwise throws `"key must be a phone key"`.
  - `expectRemoteRelayUrl(value)` returns a string of 1 to 200 characters, and otherwise throws `"url must be a string of 1 to 200 characters"`.
- `DesktopAppStore.setRemoteRelayUrl(url)` runs `relayUrlProblem(url)`. `new URL` must parse; the protocol must be `wss:`, or `ws:` with the hostname `localhost`, `127.0.0.1` or `[::1]`; username, password, search and hash must be empty; and the pathname must be `/`. On any problem it returns `withError("Use a wss:// relay URL. ws:// works only for this Mac.")`.
- Otherwise `setRemoteRelayUrl` stores `${parsed.protocol}//${parsed.host}`, the scheme and host of the parsed URL (review fix round 1). When that is over 200 bytes it refuses with "The relay URL is too long." (review fix round 2: the pairing payload holds at most 200 bytes, and IDNA can make the host longer than the typed text). `phoneAccessSettings()` runs the same check on the saved value and uses the default URL when it fails. After storing, `setRemoteRelayUrl` flushes ui-state with `uiStateOnly` (rolling back when the write fails, like `setPhoneAccessEnabled`), and emits. `owner.sync()` then restarts the bridge (Decision 9). It works on macOS only, like the switch.

### 11. Renderer

- New `apps/desktop/src/features/settings/settings-phone-section.tsx` replaces the phone group in `settings-general-section.tsx`. It holds, on macOS:
  - The existing switch row, with the two new status texts.
  - A "Relay URL" row: a text input labelled "Relay URL" and a button "Save relay URL". It saves through the action helper, so the store's error shows inline.
  - While the status is `connecting`, `connected`, `reconnecting` or `unreachable`, the phone block:
    - The paired phone's row: its name or "Unnamed phone", "Paired <toLocaleDateString()>", "Connected" or "Last seen <toLocaleString()>", and a "Revoke" button. With no paired phone, the text "No phone paired".
    - A "Pair a phone" button, disabled while `awaiting` is set.
    - The pairing panel.
- New `apps/desktop/src/features/settings/phone-pairing-code.tsx`:
  - Draws `encode(payload, { ecc: "M", border: 4 })` from `uqr` as one `<svg role="img" aria-label="Pairing code">`: a white background and one black `<path>` of 1x1 squares, at 6 CSS pixels per module.
  - Shows "Expires in m:ss", updated every second from `expiresAt`. At or after `expiresAt`, it shows "This code expired." and no QR code.
  - A "Close" button hides the panel. The parent hides the panel when `phoneAccess.awaiting` becomes set.
- New `apps/desktop/src/app/phone-confirm-dialog.tsx`, rendered by `App.tsx` whenever `snapshot.phoneAccess?.awaiting` is set:
  - A `role="dialog"` with `aria-label="Allow this phone?"`, the heading "Allow this phone?" and the name (or "Unnamed phone").
  - The text "It will see your threads and can send them messages, which can run code on this Mac."
  - When `phoneAccess.phone` is set with another key: `It replaces "<name or Unnamed phone>", which loses access.`
  - Buttons "Allow" (`confirmPhone`) and "Decline" (`revokePhone`).
- All texts get message keys in `en.ts` and `zh-CN.ts`.
- `uqr@0.1.3` (MIT, no dependencies) becomes a dependency of `apps/desktop`.

### 12. Test tools

- `crates/pi-remote-node/examples/test_phone.rs`:
  - `--name <text>` calls `initiate_with_name`.
  - A `desktop online` presence starts a new handshake in every state, not only while waiting. This matches the relay README ("The phone starts a new Noise handshake after each online") and the phone core.
  - After a new handshake succeeds, a non-interactive phone sends `subscribe` again, and an interactive phone prints `PHONE_READY` again.
  - A refused handshake still prints `PHONE_FAIL handshake: Refused` and exits 1.
- `apps/desktop/tests/helpers/remote-bridge.ts`:
  - A `name` option on `startTestPhone` and `startInteractivePhone`.
  - `allowAwaitingPhone(window)` waits for the dialog "Allow this phone?" and clicks "Allow".
  - `readPairingCode(window)` takes a screenshot of the "Pairing code" image, draws that PNG into a canvas in the page, returns its RGBA pixels, and decodes them with `jsqr` (review fix round 1: it reads what is on screen). `jsqr@1.4.0` becomes a root dev dependency.
  - `remotePhonesFile(userDataDir)` reads the saved file.
- The existing scenarios in `remote-bridge.spec.ts` and `remote-api.spec.ts` that pair a test phone call `allowAwaitingPhone` after the phone pairs. Their scenario text is unchanged.

## Rollout and compatibility

- The relay does not change, and nothing is deployed.
- **New desktop, old phone core:** the core sends no name and pairs; the prompt shows "Unnamed phone". It reaches the relay only when the room has no other phone, as today.
- **Old desktop, a phone that sends a name:** the old `Hello` type ignores the field (spike 3).
- **Bridge config and outputs:** these change shape, but main and the bridge ship in one app.
- **Saved data:** nothing was saved before (the registry lived in memory), so there is nothing to migrate. A phone paired with an older build must pair again, as it already had to after every restart.

## Spikes (all run outside the worktree on 2026-12-15)

1. **QR rendering.** `uqr@0.1.3` encoded a real-shaped 198-character `PIR:` payload (format byte, `wss://pi-relay.kirsteins.me`, a 43-character room id, 32 + 16 random bytes) at level M as version 8 (57 modules with the border). `jsqr@1.4.0` decoded the drawn pixels back to the same text.
2. **Relay handover (for TASK-360.17).** A copy of the relay with `admit` and `drop` ran under `wrangler dev`. All checks passed. The results are in TASK-360.17's notes; this change does not use them.
3. **Hello compatibility.** The current `Hello` type parsed a `Hello` JSON with a `name` that holds a control character, without error. A 64-character name of 4-byte characters made a 338-byte `Hello`, far under the Noise message size.
4. **typeshare and u64.** typeshare-core 1.13.4 generated `paired_at_ms: number` for a `u64` field with `#[typeshare(serialized_as = "number")]`, with no parse errors.
5. **Existing tests.** The bridge tests check no status after failures before the first `ready`, so Unreachable after two such failures breaks none of them. The phone core's tests use `respond()` and `Accepted::paired`, not an exhaustive `Accepted { .. }` pattern, so a new `Accepted::name` field breaks none of them.

## Review bar

The checks prove:

- Protocol: the name travels in `Hello`, and a phone without a name sends unchanged bytes.
- Bridge logic, with a fake clock and fake randomness: holding a new phone, confirm, decline, revoke, replace, the newer awaiting phone revoking the older, name cleaning, last seen, the default and configured TTL, and that state restored from saved JSON stays gated.
- On the real Electron app, with a local relay and the Rust test phone: the QR code decodes to a working payload, a code works once and expires, the prompt holds access until Allow (also across a restart), Settings shows and revokes the paired phone (also across a restart), a new phone replaces the old one or is declined, relay URL validation, saving and the unreachable status, and that an unreadable saved file is neither used nor overwritten.
- IPC: the validators for the new calls, and the architecture guards.

The checks leave out (accepted risks):

- How the QR code, dialog and section look (layout, size, contrast), and the zh-CN texts.
- The dialog in a second window: it comes from the same state push, but the tests use one window.
- The 5-minute expiry in Electron: the end-to-end test uses a 15-second lifetime. The cargo test proves the 5-minute default.
- A crash in the milliseconds between a bridge decision and the file write. After such a crash, a confirm is asked again, which is safe. A revoke could be undone, which is not safe but needs a crash inside that window.
- A real iPhone and the real phone core. The tests use the Rust test phone. The core's behaviour after a refused reconnect is covered by its own existing scenario.
- The hosted relay. The tests never reach it.

## Left out

- **Relay `admit` and `drop`, the new close code 4410, and an admitted phone replacing the connected one** -> TASK-360.17. That is why a new phone can pair only while the old phone is offline.
- **The relay closing a revoked phone's socket** -> TASK-360.17. Until then the bridge reconnects so the phone notices (Decision 5).
- **The phone id derived from the pairing secret, in the phone core** -> TASK-360.17.
- **The phone core taking the device name from the shell and sending it** -> TASK-360.17. This change adds `name` to the protocol and tests it with the Rust test phone.
- **The "relay out of date" warning, the hosted relay redeploy and its live smoke run** -> TASK-360.17.
- **Cancelling an open QR code when the panel closes.** Not asked for. An unused code still expires after 5 minutes, and a phone that uses it still needs the user's Allow.
- **Showing the paired phone and Revoke while phone access is off.** While off, no phone can connect. The block shows again when phone access is on.
- **Encrypting `remote-phones.json` with `safeStorage`.** It holds public keys, names, dates and at most 5-minute pairing secrets. The criteria ask for validated atomic writes, not encryption.
- **Warning that a relay URL change strands the paired phone.** A phone paired through another relay must pair again. This is polish.
- **Apple's user-assigned device name entitlement** (user decision). iOS 16+ gives just "iPhone".

## Size

The change has 14 scenarios (13, plus one from review fix round 1 for the unreachable status across a wake): 12 new or changed, and 2 existing scenarios repeated unchanged because their requirement text changed ("A replayed handshake does not count as a connected phone" and "Turning phone access on and off starts and ends the bridge"). The user already split the relay handover into TASK-360.17 (2026-12-15) to keep this one pull request. One change is the right size: each remaining scenario is one acceptance criterion or one rule of the gate that the criteria need.

## Risks

- **Existing end-to-end tests now need an Allow click.** All the scenarios in `remote-bridge.spec.ts` and `remote-api.spec.ts` that pair a phone get it through one helper (Decision 12).
- **The reconnect on revoke flashes "Reconnecting" for about a second.** This is accepted; `Resume` does the same.
- **A pairing secret saved in `remote-phones.json` survives a restart until it expires.** A phone that uses it still needs the user's Allow.
