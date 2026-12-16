## Context

TASK-360.3 built the relay (`apps/relay`): a Cloudflare Worker with one SQLite-backed Durable Object `Room` per room. A desktop proves the room's Ed25519 key by signing a relay challenge. A phone proves nothing to the relay: its socket takes the room's one phone slot when the slot is free, and Noise (TASK-360.2) protects the data. TASK-360.17 added `admit` (the desktop lets the pairing phone's id take over the room) and `drop` (Revoke closes the phone at once).

The relay-worker design (archive `2026-12-15-relay-worker`, Decision 3) foresaw this change: a relay challenge on the phone path, as the desktop gets.

Decisions the user made before design (do not reopen):

1. Record a real attestation and assertion on the user's iPhone "Ji17" (UDID `00008150-0014343E0E82401C`) as fixtures. Never install on any other device. Development signing with team FN5YR78T7X, the App Attest entitlement (development), Xcode automatic signing, no other App IDs.
2. The simulator and automated tests use a development bypass that only a relay run in development mode accepts. No second hosted relay. The relay README and the iOS README explain how to pair the simulator with `pnpm --filter @pi-gui/relay dev`.
3. The hosted relay is redeployed in production mode and accepts both App Attest environments (`appattestdevelop` and `appattest`) for app `FN5YR78T7X.me.kirsteins.pi` only.
4. Agents deploy through the Cloudflare MCP tools with the bundle that `wrangler deploy --dry-run --outdir` builds. Never `wrangler login`. Checks never deploy.
5. A room holds one desktop and one phone. The relay stays stateless apart from live sockets and what a room must remember to know its attested phone. The "keeps no data" requirement changes; this design says exactly what is stored and when it goes.

## Goals / Non-Goals

**Goals:** the 6 acceptance criteria of TASK-360.16, read with the user's confirmed understanding.

**Non-Goals:** TestFlight and the production entitlement (TASK-360.10), push (TASK-360.12), the threat model, load tests and unauthenticated-socket limits (TASK-360.13), App Store release, several phones per room, any change to end-to-end encryption, demo mode (it never uses the relay), CI.

## Terms

- **Proof:** the phone's first message after the relay's challenge: an attestation, an assertion, or a development proof.
- **Proven phone:** a phone socket whose proof the relay accepted. Only a proven phone is "the room's phone".
- **Development proof:** `{"type":"attest"|"assert","key":"<key>","dev":true}`. It carries no Apple data. Only a development relay accepts it.
- **Test authority:** a certificate authority that a test makes at run time with `@peculiar/x509`. Its root is given to a development relay as `APP_ATTEST_TEST_ROOT`. Scenarios that are not about App Attest itself use development proofs on a development relay ("proves itself").

## Decisions

### 1. The phone's relay handshake

URL stays `wss://<host>/v1/rooms/<room id>/phone/<phone id>`. The phone id is still derived from the pairing secret (TASK-360.17).

1. On a phone connection the relay first runs the existing early check: when a proven phone with another id is in the room and the desktop does not admit this id, it closes the new socket at once with 4403 `another phone connected` (no challenge).
2. Otherwise relay to phone, as its first message: `{"type":"challenge","nonce":"<43 base64url characters>"}` (32 random bytes, as for the desktop). The nonce lives in the socket attachment.
3. Phone to relay, as its first message (a `ping` before it is fine), exactly one of:
   - `{"type":"attest","key":"<key id>","attestation":"<attestation object>"}`
   - `{"type":"assert","key":"<key id>","assertion":"<assertion object>"}`
   - `{"type":"attest","key":"<key>","dev":true}` or `{"type":"assert","key":"<key>","dev":true}`

   Binary values are unpadded base64url. `key` must match `^[A-Za-z0-9_-]{22,43}$`. An App Attest key id is the SHA-256 of the public key (43 characters). The phone core uses its phone id as the development key.

4. **Client data** is the UTF-8 text `pi-relay-phone-v1\n<room id>\n<phone id>\n<nonce>`. The App Attest `clientDataHash` is its SHA-256. Known vector: room `room-1`, phone `WH2zbxNIaypRgFiPHCdroA`, nonce of 43 `C` characters gives `33f2f757a70e3f6ecc474fa352f353caa76a44b7ca80881489822c240660a314`. The relay test and the core test both pin this value, so the two implementations agree.
5. The relay checks in this order. The first failure closes the socket and the desktop gets no message:

   | Check                                                                                                                        | Close                      |
   | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
   | Not a text JSON object with `type` `attest` or `assert` and a valid `key` (a binary frame, other text, bad JSON)             | 4441 `proof missing`       |
   | Has a `dev` field and the relay is not in development mode                                                                   | 4445 `bypass refused`      |
   | `attest`: the desktop does not admit this phone id now                                                                       | 4446 `not admitted`        |
   | `attest` (not dev): the attestation fails any check of Decision 4                                                            | 4442 `attestation invalid` |
   | `assert`: no stored row for this phone id, or its `key` differs, or a dev proof for a row with a public key (or the reverse) | 4447 `not paired`          |
   | `assert` (not dev): the assertion's counter is not above the stored counter (checked before the signature)                   | 4444 `assertion replayed`  |
   | `assert` (not dev): bad CBOR, wrong app id hash or bad signature                                                             | 4443 `assertion invalid`   |

   The counter is checked before the signature on purpose. A resent assertion was made over an old nonce, so its signature also fails; checking the counter first gives a replay its own reason.

6. After the awaits of the crypto checks, the relay applies Decision 3 in one synchronous step, then stores (Decision 2), marks the socket proven, sends `presence` to the phone and `phone-joined` to the desktop, and updates the alarm.

Why one key per pairing: an attestation binds a new key to one room through the client data. The phone makes a new key for each pairing and drops it with the pairing. One key per install would need assertions to rooms that never stored the key, so the relay would need global state, which decision 5 forbids.

Close codes 4441 to 4447 form one block next to the existing ones. Phone core rules: 4445, 4446 and 4447 end like a refused handshake (Decision 10). 4441 to 4444 retry with backoff.

### 2. What the room stores, and when

Strictly one row per room (user decision, 2026-12-16). One SQLite table, created with `CREATE TABLE IF NOT EXISTS phone (id INTEGER PRIMARY KEY CHECK (id = 1), phone TEXT NOT NULL, key TEXT NOT NULL, public_key BLOB, counter INTEGER NOT NULL)` the first time a proof message reaches the room (not in the constructor, so a room that never sees a proof stores nothing). The `CHECK` makes a second row impossible (spike 6 used this schema).

- The row holds the last attested phone: its phone id, its key id (base64url text), the 65-byte uncompressed P-256 public key (NULL for a development key) and the last accepted assertion counter (0 after the attestation).
- **Replace:** an accepted attestation runs `INSERT OR REPLACE INTO phone VALUES (1, ?, ?, ?, 0)`. This replaces the earlier phone's key at once, before the user answers "Allow this phone?".
- **Update:** an accepted assertion runs `UPDATE phone SET counter = ? WHERE id = 1 AND phone = ? AND key = ? AND counter < ?`. When it changes no row, the relay closes with 4444, or with 4447 when the row is gone or names another phone or key.
- **Delete:** a `drop` from the desktop runs `DELETE FROM phone WHERE phone = ?`, whether or not that phone is connected. A drop for another id leaves the row.
- Nothing else is stored: no frame, no admit, no nonce, no bucket, no IP.

What follows from one row:

- **Allow:** the row is already the new phone's. The bridge sends no `drop` for the replaced phone; one would match nothing.
- **Decline:** the bridge revokes the declined phone and sends `drop` for its id, so the row is deleted. The old phone's key is gone too, so the relay refuses it with 4447 until it pairs again. The desktop removes the old phone as well (Decision 12), so Settings never lists a phone that cannot connect.
- **Revoke after a replacement:** `drop` for the old id leaves the new phone's row.
- The table never holds more than one row, so no leftover rows can pile up.

Deleted rows: SQLite leaves the old bytes in free pages, and `PRAGMA secure_delete` is not allowed in a Durable Object (spike 9). The storage scenario therefore checks rows with SQL, not raw bytes, for phone ids. The frame marker check stays on raw bytes, because frames are never written.

### 3. Room rules after a proof

In one synchronous step after the crypto awaits:

- `live` = the proven phone socket other than this one, if any. `admitted` = the authenticated desktop's attachment has `admit` equal to this phone id and `admitUntil` later than now.
- An `attest` that is no longer admitted: close with 4446.
- `live` with another id and not `admitted`: close this socket with 4403 `another phone connected` (as today).
- Store (Decision 2), mark this socket proven.
- `live` with the same id: close it with 4409 `replaced`. `live` with another id (admitted): close it with 4403. Both through `closeClient`, so `left()` sends no `phone-left` (a proven phone is in the room).
- Send `presence` to this socket and `{"type":"phone-joined"}` to the desktop, then `updateAlarm()`.

The admit is checked before the crypto too (cheap refusal), and again here.

### 4. Verifying App Attest in the Worker: `apps/relay/src/attest.ts`, no library

A small module with a minimal CBOR reader (major types 0, 2, 3, 4, 5; lengths up to 4 bytes; nesting at most 8; no trailing bytes), a minimal DER reader, and WebCrypto. Spikes 1 to 3 ran this code in workerd. Bundle: 8.3 KiB for a Worker with the verifier and a test entry (spike 4). A library (`@peculiar/x509`) would add more than 180 KB and a `reflect-metadata` polyfill, and it is not needed: every check is a signature over bytes we hold.

Exports:

```ts
export const APP_ID = "FN5YR78T7X.me.kirsteins.pi";
export const APPLE_ROOT: Uint8Array; // DER of Apple App Attestation Root CA, SHA-256 1cb9823b...c932 (spike 1)
export function clientData(room: string, phone: string, nonce: string): Uint8Array;
export async function verifyAttestation(o: {
  attestation: Uint8Array;
  key: Uint8Array;
  clientData: Uint8Array;
  roots: Uint8Array[];
  now: number;
}): Promise<
  { ok: true; publicKey: Uint8Array; environment: "appattestdevelop" | "appattest" } | { ok: false }
>;
export async function verifyAssertion(o: {
  assertion: Uint8Array;
  publicKey: Uint8Array;
  clientData: Uint8Array;
  counter: number;
}): Promise<{ ok: true; counter: number } | { ok: false; reason: "invalid" | "replayed" }>;
```

`APPLE_ROOT` is the base64 of the DER of `https://www.apple.com/certificateauthority/Apple_App_Attestation_Root_CA.pem` (subject `CN=Apple App Attestation Root CA`, valid 2020-03-18 to 2045-03-15, SHA-256 fingerprint `1cb9823ba28ba6ad2d33a006941de2ae4f513ef1d4e831b9f7e0fa7b6242c932`).

`verifyAttestation` (Apple's steps), all inside one `try`, any throw gives `{ ok: false }`:

1. CBOR map with `fmt` `apple-appattest`, `attStmt.x5c` (two DER certificates: leaf, intermediate), `authData`.
2. The leaf is signed by the intermediate and the intermediate by one of `roots`, with the signer's curve (P-256 or P-384) and the hash of the child's signature algorithm (`ecdsa-with-SHA256` or `ecdsa-with-SHA384`). Leaf, intermediate and the matching root must all be valid at `now`. The DER signature is turned into raw `r||s` for WebCrypto.
3. `nonce = SHA-256(authData || SHA-256(clientData))` equals the OCTET STRING inside the leaf extension `1.2.840.113635.100.8.2` (SEQUENCE { [1] { OCTET STRING } }).
4. SHA-256 of the leaf's 65-byte public key point equals `key`.
5. `authData[0..32]` equals SHA-256(`APP_ID`).
6. The counter `authData[33..37]` is 0.
7. The aaguid `authData[37..53]` is `appattestdevelop` or `appattest` followed by seven zero bytes.
8. The credential id (`authData[53..55]` is its length, then the id) equals `key`.

The receipt is ignored (Left out). Authenticator data may carry extensions after the credential data (Apple's 2026 attestations do, spike 2); only the fixed offsets above are read.

`verifyAssertion`: CBOR map with `signature` (DER) and `authenticatorData`. Counter `authenticatorData[33..37]`; not above `counter` gives `replayed` (checked first). Then `authenticatorData[0..32]` equals SHA-256(`APP_ID`), and the ECDSA P-256 SHA-256 signature over `SHA-256(authenticatorData || SHA-256(clientData))` verifies with `publicKey` (imported as `raw`). Failure gives `invalid`.

The relay calls these with `now = Date.now()` and `roots = [APPLE_ROOT]`, plus the test root in development mode (Decision 7).

### 5. No frames before a proof

- `Client` gets `proven: boolean` (false at connect; only phone sockets use it, the desktop keeps `authed`) and `device: string` (the key, empty until proven). `phone()` returns only a proven phone socket.
- So, with no code beyond `phone()`: desktop frames are dropped while no phone is proven, `ready.phone` is true only with a proven phone, an unproven phone gets no `presence`, and `updateAlarm` waits for a proven phone.
- An unproven phone's first non-ping message is its proof. A binary frame there closes it with 4441.
- `ready` keeps `"version":2`. The desktop needs no change to its relay handling: it already acts on `phone-joined`, which now comes only after a proof. The bridge changes only for Decision 12.

### 6. Per-device limits

- **Message rate:** a phone's token bucket belongs to its device (its key). The Room keeps `private readonly buckets = new Map<string, { tokens: number; at: number }>()`, in memory. A proven phone's messages spend from `buckets.get(device)`, created full on first use. A new socket of the same device continues the same bucket, so reconnecting does not refill it. An unproven phone and the desktop keep the per-socket bucket in the attachment, as today. `drop`, and an attestation that replaces the row, delete the bucket of the key that left the row. When the runtime evicts the Room after it is idle, the map is gone and the next bucket starts full; an idle device has a full bucket anyway (50 per second refill).
- **Connections:** a device has one live socket: a new socket of the same phone id replaces the old one (4409), and its key is bound to that one room by its attestation, which names the room. A room stores one key, so it serves one device at a time.
- Across rooms: the relay has no per-device state across rooms (decision 5), and none is needed: a key enters a room only through an attestation over that room's challenge, and an assertion is accepted only by the room that stores the key. Apple gives no stable device id without its fraud receipt service (Left out), so a person with one iPhone can still make keys for several rooms, each needing that room's desktop to admit it.
- The values stay `RATE_BURST` 100 and `RATE_PER_SECOND` 50. The README's Limits table says they count per attested device for a phone, per socket for a desktop.

### 7. Development mode and the bypass

- The Worker reads `env.RELAY_MODE`. Only the exact value `development` turns development mode on. Any other value, or none, is production. Type: `interface RelayVars { RELAY_MODE?: string; APP_ATTEST_TEST_ROOT?: string }`, read as `env as Env & RelayVars`, so `wrangler types --check` stays unchanged.
- Development mode accepts development proofs and adds the DER in `APP_ATTEST_TEST_ROOT` (standard base64) to `roots`. Production ignores `APP_ATTEST_TEST_ROOT` and refuses every `dev` proof with 4445.
- `apps/relay/package.json` `dev` becomes `wrangler dev --var RELAY_MODE:development`. `startRelay` in `test/wrangler-dev.mjs` passes the same `--var` unless `production: true`, and `--var APP_ATTEST_TEST_ROOT:<base64>` when `testRoot` is given (spike 5).
- Why a deployed relay cannot carry it: `wrangler.jsonc` has no `vars`, and `--var` exists only for `wrangler dev`. `.dev.vars` is not used and is git-ignored. The dry-run upload lists only the `ROOM` binding (spike 5). The agent's MCP upload sends only that binding. Proof: the deploy scenario checks the config has no `vars` and runs the smoke script against a local production-mode relay given a test root, and the recorded live smoke run shows the hosted relay refusing the bypass and a test attestation.

### 8. Test helpers (relay)

- `apps/relay/scripts/app-attest.mjs` (Node; imports `@peculiar/x509` 1.14.0, a new exact devDependency of `@pi-gui/relay`, and `node:crypto` webcrypto). Exports:
  - `clientData(room, phone, nonce)`: the Decision 1 text as a `Buffer`.
  - `createTestAuthority()`: makes a P-384 root and intermediate (valid from one day ago to 20 years ahead). Returns `{ root /* DER Buffer */, device(options) }`.
  - `device({ appId = "FN5YR78T7X.me.kirsteins.pi", aaguid = "appattestdevelop", signer })`: makes a P-256 key. `signer` is another authority whose intermediate signs the leaf (bad chain). Returns `{ key /* base64url key id */, publicKey /* 65 bytes */, attest(clientData, tweak) , assert(clientData, counter, tweak) }`, both returning the CBOR `Buffer`. `tweak` fields: `counter` (attestation counter), `keyId` (credential id and `key` of another key), `flip` (`"signature"` flips one byte of the leaf's or the assertion's signature), `truncate` (cut the CBOR in half).
  - A tiny CBOR writer for maps with text keys, byte strings and arrays (spike 3).
- `apps/relay/scripts/relay-client.mjs`: `connectPhone(url, room, id, proof)` gets an optional `proof`. With it, the helper reads the challenge and sends the proof for that nonce. `proof` is one of `{ dev: "attest" | "assert", key }`, `{ attest: device, tweak }`, `{ assert: device, counter, tweak }`, `{ text }` (sent as is) or `{ binary }`. `connectDesktop` gets `admit(id, ms = 60000)` as a method.
- `apps/relay/test/relay.test.mjs`: `pair()` admits the phone id, then connects the phone with a development attest. Tests that need App Attest start the relay with `startRelay({ testRoot: authority.root })`.

### 9. Real fixtures from Ji17

- **Recorder** (`apps/ios/Pi/Shell/AppAttestRecorder.swift`, inside `#if DEBUG`). `PiApp` shows `AppAttestRecorderView` instead of `RootView` when `ProcessInfo.processInfo.arguments` contains `--record-app-attest`. The view runs once: it makes a room id (32 random bytes) and a phone id (16 random bytes) as base64url, and three nonces (32 random bytes each). It calls the same `AppAttest` functions the shell's effect uses (Decision 11): attest a new key over `clientData(room, phone, nonce1)`, then assert twice over `nonce2` and `nonce3`. It writes `Documents/app-attest-fixture.json` and shows "App Attest fixture recorded" or "App Attest fixture failed: <error>".
- **Fixture** `apps/relay/test/fixtures/app-attest.json`:

  ```json
  {
    "recordedAt": "<ISO time taken right after the attestation returned>",
    "room": "<43>",
    "phone": "<22>",
    "key": "<43, base64url key id>",
    "attestation": { "nonce": "<43>", "object": "<base64url>" },
    "assertions": [
      { "nonce": "<43>", "object": "<base64url>" },
      { "nonce": "<43>", "object": "<base64url>" }
    ]
  }
  ```

  It holds no private key: App Attest private keys never leave the Secure Enclave. It holds no device name and no UDID. The attestation's receipt is Apple-signed data about the key and the app, with no user data.

- **Command** `node apps/ios/scripts/ios.mjs record-app-attest --device <udid>`. `--device` has no default. It exits 2 unless `xcrun devicectl list devices` lists that UDID as a physical device. Steps: the `build` steps (Rust core with the device slice, generated package, project); `xcodebuild build -project apps/ios/Pi.xcodeproj -scheme Pi -configuration Debug -destination id=<udid> -derivedDataPath target/ios-device -skipPackagePluginValidation -allowProvisioningUpdates` (scheme build action builds only `Pi`, so `PiUITests` is neither built nor signed); `xcrun devicectl device install app --device <udid> target/ios-device/Build/Products/Debug-iphoneos/Pi.app`; `xcrun devicectl device process launch --device <udid> --terminate-existing me.kirsteins.pi --record-app-attest`. When the launch output contains `Locked`, it prints "Unlock the iPhone and keep it unlocked, then run this command again." and exits 3. Then every 2 seconds for 90 seconds it tries `xcrun devicectl device copy from --device <udid> --domain-type appDataContainer --domain-identifier me.kirsteins.pi --source Documents/app-attest-fixture.json --destination <temp file>`. It checks the shape above (every field present, base64url, two assertions) and writes `apps/relay/test/fixtures/app-attest.json`. It never uninstalls.
- **Harness** `apps/relay/test/attest-harness/` (`wrangler.jsonc` with name `pi-relay-attest-harness`, main `worker.ts`, compatibility date `2026-12-01`; `worker.ts` imports `../../src/attest.ts`). `POST /attestation` with `{ object, key, room, phone, nonce, now }` answers the result of `verifyAttestation` with `roots: [APPLE_ROOT]` (public key as base64url). `POST /assertion` with `{ object, publicKey, room, phone, nonce, counter }` answers the result of `verifyAssertion`. The test starts it with `startRelay({ dir })`, so the real-fixture check runs in workerd.
- Leaf certificates are short-lived (3 days for Apple's 2026 sample, about 11 months for 2024 samples, spike 1), so the test verifies at `recordedAt`.

### 10. Phone core (`crates/pi-remote-core`)

- `effects.rs`:

  ```rust
  pub enum AttestOperation {
      Attest { client_data_hash: Vec<u8> },
      Assert { key: Vec<u8>, client_data_hash: Vec<u8> },
  }
  pub enum AttestOutput {
      Attested { key: Vec<u8>, attestation: Vec<u8> },
      Asserted { assertion: Vec<u8> },
      Unsupported,
      Failed,
  }
  impl Operation for AttestOperation { type Output = AttestOutput; }
  // Effect gets Attest(AttestOperation); Event gets #[serde(skip)] #[facet(skip)] Proof { conn: u32, output: AttestOutput }
  ```

  Same derives and `#[repr(C)]` as `SocketOperation`.

- `credentials.rs`: `#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)] pub(crate) enum RelayKey { Apple(String), Dev }` (the `String` is the base64url key id). `Credentials` gets `#[serde(default)] pub relay_key: Option<RelayKey>`. `PendingPairing` gets `relay_key: Option<RelayKey>` (accepted by the relay). Saved credentials of an older core read with `None`.
- `connection.rs`:
  - `Model` gets `sent_key: Option<RelayKey>`: a new key sent in an `attest` on this connection, not yet accepted. `connect()` clears it.
  - Text `{"type":"challenge","nonce":<string>}` calls `on_challenge(nonce)`: client data from the target's room id, phone id and the nonce (Decision 1), hashed with `sha2` (`sha2 = "0.11"`, already in `Cargo.lock`). The accepted key is `creds.relay_key` or `pending.relay_key`. `Some(Dev)`: send `{"type":"assert","key":"<phone id>","dev":true}` at once. `Some(Apple(k))`: request `Assert { key: decode(k), client_data_hash }`. `None`: request `Attest { client_data_hash }`.
  - `Event::Proof { conn, output }` (ignored for a stale `conn` or a closed socket): `Attested` sends `{"type":"attest","key":<b64url key>,"attestation":<b64url>}` and sets `sent_key = Some(Apple(..))`. `Asserted` sends `{"type":"assert","key":<the saved key>,"assertion":<b64url>}`. `Unsupported` while no key is accepted sends `{"type":"attest","key":"<phone id>","dev":true}` and sets `sent_key = Some(Dev)`; with an accepted Apple key it acts as `Failed`. `Failed` calls `drop_socket()` (backoff).
  - On a `presence` text, when `sent_key` is set and a pairing is pending, move it into `pending.relay_key`. `Credentials::new` takes the pending `relay_key`.
  - `RELAY_CLOSE_RULES` gets `(4445, "bypass refused", CloseRule::Refused)`, `(4446, "not admitted", CloseRule::Refused)` and `(4447, "not paired", CloseRule::Refused)`. Move the body of the `InitiatorError::Refused` branch into `fn refused(&mut self) -> Cmd` and call it from both places: with credentials it shows Revoked and deletes them, while pairing it shows Unpaired with `PairingError::Refused`. Other codes keep `lost(false)`. After 4442 while pairing, no key was accepted, so the next connection attests a new key with no extra code.
  - A relay that sends `presence` with no challenge (an older relay) gets no proof, as today.
- Run the typegen test and `node scripts/check-remote-core-portable.mjs`; the effect uses no Apple API.

### 11. iOS shell and signing (`apps/ios`)

- `project.yml`, target `Pi` only: `entitlements: { path: Pi/Pi.entitlements, properties: { com.apple.developer.devicecheck.appattest-environment: development } }` and settings `DEVELOPMENT_TEAM: FN5YR78T7X`, `CODE_SIGN_STYLE: Automatic`. `PiUITests` gets no team. Commit `Pi/Pi.entitlements` as XcodeGen writes it.
- Simulator builds keep `buildApp`'s overrides (`CODE_SIGN_IDENTITY=-`, `CODE_SIGN_STYLE=Manual`, `DEVELOPMENT_TEAM=`), so nothing there touches the account.
- `crates/pi-remote-core/boltffi.toml`: `ios_architectures = ["arm64"]`. `build()` also runs `rustup target add aarch64-apple-ios`. The core builds for that target (spike 8).
- `Pi/Shell/AppAttest.swift`: `enum AppAttest` with `static func perform(_ operation: AttestOperation) async -> AttestOutput`. `DCAppAttestService.shared.isSupported` false (the simulator) gives `.unsupported`. `Attest`: `generateKey()`, then `attestKey(_:clientDataHash:)`; the key id string is standard base64 and is returned as its bytes. `Assert`: base64-encode the key bytes, then `generateAssertion(_:clientDataHash:)`. Any error gives `.failed`. The recorder uses `attest(clientDataHash:)` and `assert(key:clientDataHash:)` from the same type.
- `CoreShell.perform`: `case .attest(let operation)` runs `AppAttest.perform` in a `Task` and resolves the request with the bincode of the output.
- The key id is part of the credentials, which the shell already keeps in the Keychain through the store effect.
- `ios.mjs signing`: runs `xcodegen generate`, then checks with `xcodebuild -showBuildSettings` that target `Pi` (Debug and Release) has `DEVELOPMENT_TEAM` `FN5YR78T7X`, `CODE_SIGN_STYLE` `Automatic`, `CODE_SIGN_ENTITLEMENTS` `Pi/Pi.entitlements` and `PRODUCT_BUNDLE_IDENTIFIER` `me.kirsteins.pi`; that `Pi/Pi.entitlements` holds exactly `com.apple.developer.devicecheck.appattest-environment` = `development`; and that `PiUITests` has an empty `DEVELOPMENT_TEAM`. Exits 1 with the first difference.

### 12. Rust test phone, desktop test helpers and the bridge

- `crates/pi-remote-node/examples/test_phone.rs`: on `{"type":"challenge",...}` it sends `{"type":"attest","key":"<phone id>","dev":true}` when run with `--pair`, else `{"type":"assert","key":"<phone id>","dev":true}`. Remove `--phone-id`: the id is always `payload.secret.phone_id()`. It already prints `PHONE_FAIL relay closed <code> <reason>` on a close.
- `apps/desktop/tests/helpers/remote-bridge.ts`: `newTestPhoneIdentity()` takes no options and `TestPhoneIdentity` has no `phoneId`. Remove `--phone-id` from `startTestPhone` and `startInteractivePhone`. Update callers.
- `confirm` in `crates/pi-remote-node/src/bridge.rs` does not change: on Allow the relay's row is already the new phone's.
- **Decline removes the paired phone too (the smaller of the two options).** Decline calls main's `revokePhone` with the awaiting key, which reaches the bridge's `revoke`. In `revoke`, when the revoked key is the awaiting record's key and `saved.phone` is set, first run the existing revoke steps for the awaiting key (its `drop`, registry revoke, clear `awaiting`), then run them for the paired phone's key (registry revoke, clear `phone`; its `drop` matches nothing at the relay and is harmless). Then reconnect once when either key held the current session. Settings then shows "No phone paired" through the existing saved-phones report. Marking the old phone "must pair again" instead was rejected: it needs a new record state, a new Settings row text in two catalogs and a saved-file field, while removing reuses Revoke.
- **The dialog says it before the user decides.** In `apps/desktop/src/i18n/messages/en.ts`, `phoneConfirm.replaces` becomes `It replaces "{name}". "{name}" loses access even if you decline, and must pair again.` `zh-CN.ts` has no `phoneConfirm.replaces` key today and falls back to English; leave it so. `phone-confirm-dialog.tsx` already passes `name`.

### 13. Smoke script and the deployed run

`apps/relay/scripts/smoke.mjs <url> [--idle <s>]` checks production behaviour only. Each line prints after its step passes. A failure prints `RELAY_SMOKE_FAILED <message>` and exits 1. It makes a fresh test authority.

```text
desktop ready              ready is {"type":"ready","phone":false,"version":2}
idle <n> s
unproven phone refused     phone U (random id) gets a challenge, sends a 3-byte binary frame, closed 4441 proof missing
bypass refused             desktop admits phone X (ms 60000); X sends a dev attest; closed 4445 bypass refused
test attestation refused   X sends a test-authority attestation over its challenge; closed 4442 attestation invalid
unpaired phone refused     phone Y (random id) sends a test-authority assertion; closed 4447 not paired
desktop got no phone       500 ms later the desktop got no message after ready; it admits X with ms 0 and closes
RELAY_SMOKE_OK
```

Handover, admit and drop stay covered by the relay scenarios on the local runtime. The deploy test runs the script against a local relay started with `production: true` and `testRoot` set, which proves the script passes and the test root is ignored in production.

The deployed-run test becomes `the deployed run records a live smoke run of the current bundle in production mode`: the last hash in `## Deployed run` equals the dry-run `worker.js` hash, and after it the output block holds the lines `desktop ready`, `unproven phone refused`, `bypass refused`, `test attestation refused`, `unpaired phone refused` and `desktop got no phone` in order, no `RELAY_SMOKE_FAILED`, and ends with `RELAY_SMOKE_OK`.

### 14. Deploy (implementer, through the Cloudflare MCP tools)

1. `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` with no login. `shasum -a 256 /tmp/pi-relay-bundle/worker.js`.
2. Upload a new version of Worker `pi-relay` through the Cloudflare API: `worker.js` as the main module, `compatibility_date` `2026-12-01`, the one binding `ROOM` (Durable Object namespace, class `Room`), no migration (`v1` is applied; SQL in a SQLite-backed class needs none), and no vars. Do not touch the custom domain, `workers.dev` or preview URLs. Read the script's settings back and check the bindings are exactly `ROOM`.
3. `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20` must print `RELAY_SMOKE_OK`.
4. Add an update to `## Deployed run`: date, hash, steps, command and full output.
5. Repeat 1 to 4 after any later relay code change.

### 15. Docs

- `apps/relay/README.md`:
  - `## Protocol`: the phone connection rewritten after Decision 1 (challenge, the three proof messages, client data, the check table, "a socket is the room's phone only after its proof"), and `drop` deletes the stored key.
  - `## Limits`: the rate rows say "per attested device for a phone, per socket for a desktop", and a sentence on one live socket per device.
  - `## Close codes`: rows for 4441 to 4447.
  - New `## App Attest`: what the relay checks, `APP_ID` `FN5YR78T7X.me.kirsteins.pi`, both environments (`appattestdevelop`, `appattest`), what a room stores and when it is deleted, `RELAY_MODE` (`development` only for local use, never on a public relay), `APP_ATTEST_TEST_ROOT`, and that a fork of the app with another app id must change `APP_ID` in `src/attest.ts`.
  - `## Develop and test`: `pnpm --filter @pi-gui/relay dev` runs a development relay on `ws://localhost:8787`; to pair the simulator, set the desktop's relay URL in `Settings -> Phone access` to it.
  - `## Self-hosting`: a deployed relay runs in production mode; do not set `RELAY_MODE`.
- `apps/ios/README.md`: "Signing" rewritten (simulator unsigned as before; `record-app-attest` signs `Pi` only, with team FN5YR78T7X and the App Attest entitlement; never run it for any device but the one named); a "Pair the simulator" section (`pnpm --filter @pi-gui/relay dev`, `Settings -> Phone access`); the `signing` and `record-app-attest` commands in the command table.
- `crates/pi-remote-protocol/README.md` "What the relay can see": the App Attest key id, the public key and the counter of the paired phone.
- `docs/remote-architecture.md`: one paragraph on the phone proof, linking the relay README.

## Rollout and compatibility

1. The hosted relay is deployed last in the task, after the fixtures are recorded and all local checks pass.
2. Desktops of any version keep working: the desktop path is unchanged, and `admit` and `drop` already exist.
3. Phone cores and test phones from before this change send no proof. On the new relay they are closed with 4441 and retry. No phone app has shipped.
4. Saved simulator pairings have no `relay_key`. On the new relay the core attests, is not admitted (4446) and shows Revoked. The developer pairs again.
5. The simulator cannot use the hosted relay any more; it pairs with a local development relay (README).

## Spikes (all on 2026-12-16, outside the worktree, in `/tmp/relay-attest-spike/`)

Machine: macOS 27, Apple silicon, Node 26.4.0, wrangler 4.173.1 (installed in the spike folder; the worktree has no `node_modules`), Xcode 27.0, Rust with the `aarch64-apple-ios` target.

| #   | What                                                                                              | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Apple root and real Apple attestations in workerd                                                 | Holds. The root from apple.com has SHA-256 `1cb9823b...c932`, valid 2020-03-18 to 2045-03-15. Real attestations from `github.com/uebelack/node-app-attest` test fixtures (a development and a production one, team V8H6LQ9448, leaf valid 2024-02 to 2024-12/2025-01) verified with the Decision 4 code under `wrangler dev` at 2024-06-01: environment `appattestdevelop` and `appattest`, 65-byte public key. At 2026-12-16 both failed with `validity`. With app id `FN5YR78T7X.me.kirsteins.pi` both failed with `app id`. With other client data both failed with `nonce`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2   | Apple's 2026 documentation sample (authData with extensions, leaf valid 2026-04-20 to 2026-04-23) | The chain verified at 2026-04-21 and the parser read the 226-byte authData. Its published challenge is a placeholder, so the nonce did not match; this tells nothing about our code. Leaf lifetimes go down to 3 days, so fixtures must be checked at their recorded time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 3   | Real assertion and test-authority path in workerd                                                 | Holds. The library's real assertion (P-256 key from its test) verified with counter 0 -> 1; with stored counter 1 it gave `replayed`; with other client data `signature`. A P-384 root and intermediate and a P-256 leaf with the nonce extension, made in Node with `@peculiar/x509` 1.14.0, verified with that root as a trust anchor; other client data gave `nonce`; an assertion signed with WebCrypto (raw -> DER) verified, and its replay gave `replayed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 4   | Bundle size                                                                                       | `wrangler deploy --dry-run` of a Worker with the verifier and a test entry: 8.27 KiB, 2.81 KiB gzip. No library in the bundle.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 5   | Development vars                                                                                  | `wrangler dev --var RELAY_MODE:development --var APP_ATTEST_TEST_ROOT:<800 base64 chars>` reached the Durable Object as `development` and 800 characters. Without `--var` both were absent. The dry run listed only `env.ROOM` as a binding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 6   | SQL storage in the Durable Object                                                                 | `CREATE TABLE IF NOT EXISTS phone (...)`, `INSERT OR REPLACE`, `DELETE` worked under `wrangler dev`. After a stop, `node:sqlite` read the room's file: tables `__miniflare_do_name` and `phone`, the row with a BLOB key and counter 7. After `DELETE`, a restart on the same folder showed 0 rows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 7   | Development signing for Ji17 with App Attest                                                      | Holds with no user action. A minimal app (`me.kirsteins.pi`, one target, the entitlement `development`, team FN5YR78T7X, automatic signing) built with `xcodebuild build -destination id=00008150-0014343E0E82401C -allowProvisioningUpdates`. Xcode made a new "iOS Team Provisioning Profile: me.kirsteins.pi" (created 2026-12-16 08:04) with `com.apple.developer.devicecheck.appattest-environment` [development, production] and Ji17 in it. The signed app had the entitlement `development`. Signing identity "Apple Development: Janis Kirsteins (5VPDLF9F2U)", OU FN5YR78T7X. No other App ID was touched (one target).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 8   | Device slice of the core, packaged, linked and signed                                             | Holds with no user action. In a copy of the committed tree (`git archive HEAD`) under `/tmp/relay-attest-spike/repo`, with `ios_architectures = ["arm64"]` in `boltffi.toml` and the Decision 11 `project.yml` changes: `cargo install --locked boltffi_cli --version 0.32.1` (into the spike folder) gave `boltffi 0.32.1`. The codegen step and `boltffi pack apple --release` (with `IPHONEOS_DEPLOYMENT_TARGET=18.0`, as `ios.mjs build` runs it) made `PiRemoteCore.xcframework` with the slices `ios-arm64` and `ios-arm64-simulator`. `xcodebuild build -scheme Pi -configuration Debug -destination id=00008150-0014343E0E82401C -derivedDataPath <spike>/target/ios-device -skipPackagePluginValidation -allowProvisioningUpdates` succeeded: it linked `Pi.app/Pi` and `Pi.debug.dylib` (arm64, platform iOS, minos 18.0, 612 core and BoltFFI symbols), signed with "Apple Development: Janis Kirsteins (5VPDLF9F2U)" and "iOS Team Provisioning Profile: me.kirsteins.pi". `codesign --verify --strict` passed, and the entitlements were `FN5YR78T7X.me.kirsteins.pi`, team FN5YR78T7X and App Attest `development`. No `PiUITests` product was built, the log never names `PiUITests`, and the only profile for these App IDs is `FN5YR78T7X.me.kirsteins.pi`. The simulator build with `buildApp`'s overrides (`CODE_SIGN_IDENTITY=-`, `CODE_SIGN_STYLE=Manual`, `DEVELOPMENT_TEAM=`) still succeeded with the same project (`TEST BUILD SUCCEEDED`). Nothing was installed on any device in this spike. |
| 9   | Deleted rows on disk                                                                              | After `DELETE`, the string of the deleted row was still in the SQLite file (free pages). `PRAGMA secure_delete` returned `SQLITE_AUTH`. So the storage check uses SQL rows for phone ids.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 10  | Ji17 state and the recording path                                                                 | Ji17: iOS 27.2.1, Developer Mode enabled, paired, connected over the local network. The minimal app installed with `xcrun devicectl device install app` with no user action. `devicectl device process launch` failed with `Locked` ("the device was not, or could not be, unlocked"). With the app installed, `devicectl device info files --domain-type appDataContainer --domain-identifier me.kirsteins.pi` listed `Documents`, so `copy from` can read it. The spike app was then uninstalled; Ji17 has no `me.kirsteins.pi` now.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 11  | Client data vector                                                                                | Node: SHA-256 of `pi-relay-phone-v1\nroom-1\nWH2zbxNIaypRgFiPHCdroA\n` + 43 `C` is `33f2f757a70e3f6ecc474fa352f353caa76a44b7ca80881489822c240660a314`. `WH2zbxNIaypRgFiPHCdroA` is the phone id of a secret of 16 bytes of value 5 (TASK-360.17).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

What needs the user (build task 9.2): unlock Ji17 and keep it unlocked while the recorder runs, about one minute. Everything else (signing, install, launch, copy) ran without the user in the spikes.

## Review bar

The checks prove:

- Relay, in the local Workers runtime: the challenge; admitted attestations join and store their key; every listed kind of bad attestation and an unadmitted one are refused with their codes; assertions join and raise the stored counter; missing, invalid, replayed and unpaired proofs are refused with their codes; no frame passes before a proof; the development proof works only in development mode, and a production relay ignores a test root; the per-device bucket survives a reconnect; that the room stores one row, that a new attestation replaces it and that `drop` deletes it; the old room rules (one phone, replace, admit, drop, presence) with proven phones; the docs and the config.
- The verifier with real Apple data, in workerd: the attestation and two assertions recorded on Ji17 verify against Apple's root at their recorded time, with order, replay and tampering refused, and the client data vector.
- Phone core logic, with a fake shell and a fake relay: attest on pairing, assert after a relaunch, the key in the credentials, the development fallback, and the close-code rules.
- Desktop, on the real Electron app with a local development relay and the Rust test phone: pairing, Allow, Decline (which removes both phones) and Revoke with the new relay answers, and the new dialog text. The bridge's Decline rule is also checked in its unit test.
- iOS: signing settings and the entitlement; the simulator pairing scenario (existing, `ios-app`) passes with the new relay, which accepts only a proof, so the simulator's development proof works end to end.
- Deploy record: the README's last run is of the current bundle and shows the hosted relay refusing an unproven phone, the bypass, a test attestation and an unpaired phone.

The checks leave out (accepted risks):

- **The Swift `DCAppAttestService` glue on a device in a check.** It runs once on Ji17 in the recording task, and its output is the fixture. No check runs a device.
- **The live hosted relay with a real phone.** The live smoke run cannot make an Apple attestation; the real path is proven on the fixtures, not live.
- **The recorded live run itself.** The check reads the record; a faked record would pass. The implementer runs it in Decision 14.
- **Hibernation and eviction.** The tests do not force the Room out of memory. The nonce lives in the attachment; the bucket map resets only after idle time.
- **Concurrent assertions of one key.** The `UPDATE ... WHERE counter < ?` rule is read in review, not raced in a test.
- **How the iOS app looks on a refusal.** The core's states are tested; the screens are unchanged.

## Left out

- **Apple's fraud receipt and risk metric.** It needs server calls to Apple and gives per-device counts across keys. Not asked; TASK-360.13 can weigh it.
- **A proof timeout and a cap on unproven phone sockets per room, and per-IP limits.** Unproven sockets get nothing and are closed by the heartbeat sweep. TASK-360.13 (threat model and load tests).
- **A per-device connection-rate limit.** One live socket per device covers the connection limit; a rate on reconnects was not asked.
- **Telling the desktop when a pairing attested but never finished its Noise handshake.** One row means such a pairing (the new app is killed between its attestation and its handshake) already replaced the paired phone's key. The paired phone then gets 4447, shows Revoked and must pair again, while the desktop still lists it until the next pairing. This is rare, needs the user's own fresh pairing code, and follows from the user's one-row decision. No leftover rows pile up: the table holds at most one.
- **Queueing a `drop` while the relay is unreachable.** The row then stays until the next attestation replaces it; the dropped phone can prove itself and reach Noise, which refuses it, as before this change.
- **A phone screen that names the bypass refusal.** A simulator against a production relay shows pairing refused; the READMEs explain.
- **A live pairing of Ji17 with the desktop through the hosted relay.** It needs hands to scan a QR code, so it cannot be a check. The user can do it any time after the deploy.
- **A protocol version bump.** Nothing reads it: the desktop is unchanged, and the phone sees the challenge.
- **Checking the intermediate's name and constraints.** Only Apple's root can sign an accepted intermediate.
- **The production entitlement and TestFlight** (TASK-360.10).

## Risks / Trade-offs

- [The hand-written CBOR and DER readers] -> They fail closed: every accepted value is covered by a signature that WebCrypto checks over the exact bytes read. Negative scenarios cover truncation, flipped bytes, a foreign chain and every field.
- [A pairing code holder (for example someone who photographs the QR code) attests in the 5 minutes] -> Their key replaces the paired phone's key. The desktop shows "Allow this phone?" for them. Decline removes both phones, and the user pairs the real phone again. Accepted by the user (2026-12-16).
- [The user declines a new phone by mistake] -> The paired phone must pair again. The dialog says so before the user decides.
- [A revoked phone whose `drop` was lost] -> It can still reach Noise, which refuses it (the state before this change).
- [The hosted relay refuses the simulator] -> Developers run a local development relay; both READMEs say how.
- [App Attest outages during pairing] -> The shell reports `Failed`, the core retries with backoff.
- [Two sockets of one key assert at once] -> One gets 4444 and retries with backoff; the counter update is conditional.
- [`RELAY_MODE` set on a public relay by a self-hoster] -> It would accept the bypass. The README says never to; the hosted relay's live run proves it is off there.

## Size

The change has 26 scenarios in its delta specs: 17 relay, 3 phone core, 1 bridge, 4 desktop pairing, 1 iOS. 3 relay scenarios are restated unchanged because their requirement text changed; the rest are new or changed. The existing iOS simulator pairing scenario is not in the delta; it must keep passing (task 5.2).

Recommendation: keep one change. The parts are one protocol. A relay slice alone would refuse every phone core and break the desktop end-to-end tests until the core and the test phone follow. A phone slice alone has nothing to talk to. The Ji17 fixtures and the deploy close the loop and need everything before them.

If the user wants slices anyway, the least bad split is two backlog subtasks: (a) relay, core, test phone, desktop tests, docs, with development proofs and the test authority only, not deployed; (b) iOS signing and shell, the Ji17 fixtures and the real-root scenario, and the production deploy. Slice (a) alone is not usable by anyone outside the repository, so this design does not recommend it.

## Review fix round 1

Reviewer findings on PR #164 at `85e6d14e`. The designer reproduced all three with `/tmp/relay-review-probe/probe.mjs`, which uses the checked-in `startRelay` and relay client helpers:

- Development relay: admit P for 60 s, P attests, drop P. The drop gave 4410 and `phone-left`, P's assertion gave 4447, and then a new development attest for P gave `presence: online`.
- Production relay: an attest with a valid key and `"dev":false`, `"dev":null` or `"dev":"yes"` was closed with 4441. `"dev":true` was closed with 4445.
- The no-proof test authenticates the desktop before the phone connects, so its `ready.phone` check cannot see a phone at all.

### Finding 1 (accepted, Rule 1): `drop` must end a matching admit

The requirement says a dropped phone cannot prove itself again "until the desktop admits it" again. The worker's `drop` branch in `control()` deletes the key but leaves the desktop attachment's `admit` and `admitUntil`. Both `admits()` checks then pass on the old admit, also for an attestation whose verification was in flight when the drop arrived.

Fix, in `apps/relay/src/worker.ts`, `control()`, `drop` branch. As its first statement, before the SQL delete, add:

```ts
if (client.admit === id) {
  client.admit = "";
  client.admitUntil = 0;
  ws.serializeAttachment(client);
}
```

Use `client`, not a fresh `deserializeAttachment()`, so the token bucket update of this message is kept (as the `admit` branch does). No other change is needed. The final `admits(client.phone)` check after the crypto awaits reads the desktop's attachment again, so an attestation in flight during the drop is closed with 4446. A drop that comes after that check runs after the row is written, so it deletes the row and closes the phone with 4410, as today.

Contract change: the requirement "The desktop can drop its phone at once" now says the drop ends the admit for that id. Its scenario "Drop closes only the matching phone" adds a final step: still within the 60000 ms admit, A sends a new attestation and is closed with 4446 `not admitted`.

Test: in `apps/relay/test/relay.test.mjs`, extend `drop closes only the matching phone and deletes its key`. `pair()` already admits A with `ms` 60000. After the existing 4447 step, connect A again with `devAttest(id)` (the helper `pair()` uses) and assert `{ code: 4446, reason: "not admitted" }` within 1000 ms, then keep the existing `sleep(500)` and `desktop.received` empty check last. Before the fix this step fails: A gets `presence: online`.

Docs: `apps/relay/README.md`, protocol item 7. Replace "so the phone cannot prove itself again until the desktop admits it and it attests again" with "and ends the desktop's admit for that id, so the phone cannot prove itself again until a new admit and a new attestation".

### Finding 2 (accepted, Rule 1): any `dev` field in production gives 4445

The requirement says a relay without development mode SHALL close any proof with a `dev` field with 4445. `parseProof()` returns null for a `dev` value other than `true`, so `prove()` closes it with 4441 before the production guard.

Fix, in `apps/relay/src/worker.ts`:

1. `interface Proof` gets `devValue: unknown`.
2. In `parseProof()`, delete the line `if ("dev" in o && o.dev !== true) return null;`, and add `devValue: o.dev` to the returned object. `dev` stays `"dev" in o`.
3. In `prove()`, directly after the `proof.dev && !this.development` check (4445), add: `if (proof.dev && proof.devValue !== true) { await this.closeClient(ws, CLOSE.proofMissing); return; }`.

So: production closes every proof with a `dev` field with 4445, whatever the value. Development closes a `dev` field that is not `true` with 4441, as before.

Contract change: the production part of the scenario "A production relay refuses the bypass and the test root, and a development relay accepts the bypass" adds an attest with `"dev":false` and one with `"dev":null`, each closed with 4445.

Test: in `only a development relay accepts the development proof and a test root`, on the production relay after the existing development attest for X, connect two more X sockets with `connectPhone(production.url, key.room, idX, { text: JSON.stringify({ type: "attest", key: idX, dev: false }) })` and the same with `dev: null` (the `{ text }` option sends the text as the first message without waiting for the challenge, which the relay accepts). Each must be closed with `{ code: 4445, reason: "bypass refused" }`. Before the fix both get 4441.

Docs: README protocol check table, row "Has a `dev` field ...": append "(any value)". Add a row after it: "Has a `dev` field whose value is not `true` (development mode) | 4441 `proof missing`".

### Finding 3 (accepted, Rule 3): the no-proof check must authenticate the desktop while the unproven phone is in the room

The requirement says `ready` SHALL report no phone while the only phone is unproven. The test authenticates the desktop first, so `ready` runs before the phone exists, and the mutation `this.clients("phone").length > 0` survives. The code is right today (the probe got `ready.phone: false` with an unproven phone connected first); only the check is too weak.

Contract change: the scenario "A room with only an unproven phone forwards nothing" now has the phone socket connect first and the desktop authenticate while it is open.

Test: rewrite `a room forwards nothing until a phone has proven itself`:

1. `const phone = await connectPhone(url, key.room, phoneId());` and assert its first message has `type` `challenge`.
2. Then `const desktop = await connectDesktop(url, key);` and assert `await desktop.nextJson()` equals `ready(false)`.
3. The rest stays: the desktop sends `bytes(4)`, `sleep(500)`, the phone sends `bytes(4)`, the phone is closed with 4441 `proof missing`, `phone.received` and `desktop.received` are empty.

With the mutation above, step 2 gets `"phone":true` and fails. The worker needs no change.

### After the fixes

Relay code changes, so the bundle hash changes, and `the deployed run records a live smoke run of the current bundle in production mode` fails until the hosted relay is redeployed (Decision 14, steps 1 to 4).

### Refuted findings

None.
