## Why

The hosted relay `wss://pi-relay.kirsteins.me` is shared by every App Store user. Anyone can open a WebSocket to it, and a room relays frames to any phone socket that takes its empty phone slot. Its abuse limits need an identity that is hard to fake, with no accounts and no personal data. Apple App Attest gives a hardware-backed key per app install, and Apple attests that the key belongs to a genuine copy of `me.kirsteins.pi` (team FN5YR78T7X) on a genuine device. This is TASK-360.16.

## What Changes

- **Phone proof.** The relay sends each phone socket a challenge, as it does for the desktop. The phone's first message proves it: an App Attest **attestation** of a new key the first time it joins a room, an App Attest **assertion** by that key on every later connection. The client data binds the proof to the room, the phone id and the fresh challenge.
- **Admitted keys only.** The relay accepts an attestation only for a phone id the desktop admits now (the pairing phone). It checks Apple's certificate chain, the app id, the counter, the key id and the challenge.
- **One stored key per room.** The room's Durable Object stores one row: the last attested phone's id, key id, public key and assertion counter. A new phone's accepted attestation replaces it at once, before the user answers "Allow this phone?". A `drop` for that phone id deletes it. Nothing else is stored.
- **Decline removes both phones.** Because the old key is already replaced, Decline revokes the declined phone and the paired phone, and the dialog says the paired phone must pair again.
- **No frames before a proof.** A phone socket counts as the room's phone only after its proof is accepted. Until then it gets no presence and the desktop gets no `phone-joined`, and frames do not pass.
- **Distinct close codes.** 4441 `proof missing`, 4442 `attestation invalid`, 4443 `assertion invalid`, 4444 `assertion replayed`, 4445 `bypass refused`, 4446 `not admitted`, 4447 `not paired`.
- **Per-device limits.** A phone's message bucket belongs to its attested key, so a new socket of the same device keeps the bucket. A device has one live socket.
- **Development bypass.** A relay run with `RELAY_MODE=development` (the `pnpm --filter @pi-gui/relay dev` script and the test helper) accepts a development proof with no Apple data, and a test certificate authority. A relay without that setting refuses both. The simulator and automated tests use it.
- **Phone core.** A new platform-neutral App Attest effect. The core attests on pairing, asserts afterwards, saves the key id with its credentials, and falls back to the development proof when the shell has no App Attest.
- **iOS app.** The shell implements the effect with `DCAppAttestService`. The app is development-signed for team FN5YR78T7X with the App Attest entitlement. A debug-only recorder makes a real attestation and two assertions on the user's iPhone "Ji17", which become test fixtures.
- **Deploy.** The hosted relay is redeployed in production mode through the Cloudflare MCP tools. The live smoke run now proves that the hosted relay refuses unproven phones, the bypass, test attestations and unpaired phones. Handover stays covered on the local runtime.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `relay`: phone challenge and proof, attestation and assertion checks, the development bypass, stored phone keys, per-device rate, new close codes, docs and the production smoke run.
- `remote-client-core`: the App Attest effect and the proof on each relay connection.
- `desktop-remote-bridge`: revoking the awaiting phone also revokes the paired phone.
- `desktop-phone-pairing`: what a reused, expired, declined or revoked phone now sees (a relay close instead of a refused handshake), no more random-id phones, and Decline removes the paired phone too, with a new dialog text.
- `ios-app`: development signing with the App Attest entitlement.

## Impact

- `apps/relay`: `src/worker.ts`, `src/limits.ts`, new `src/attest.ts`, `scripts/smoke.mjs`, `scripts/relay-client.mjs`, new `scripts/app-attest.mjs`, `package.json` (`dev` script, devDependency `@peculiar/x509`), tests, a workerd test harness, the recorded fixture, `README.md`. The hosted Worker gets a new script version with no migration and no vars.
- `crates/pi-remote-core`: effect, connection, credentials, tests. `crates/pi-remote-node/examples/test_phone.rs` sends the development proof.
- `crates/pi-remote-node/src/bridge.rs`: `revoke` of the awaiting phone also revokes the paired phone.
- `apps/desktop`: the `phoneConfirm.replaces` text in `en.ts`, test helpers and `tests/core/phone-pairing.spec.ts`.
- `apps/ios`: `project.yml`, a new entitlements file, the App Attest shell code, the debug recorder, `scripts/ios.mjs` (device slice, `signing` and `record-app-attest` commands), `README.md`.
- Compatibility: phone cores and test phones from before this change send no proof and are refused with 4441. No phone app has shipped. Saved simulator pairings without a key are dropped and must pair again.
