## Why

A relay room holds one desktop and one phone. Today the relay refuses a second phone with 4403, and the desktop cannot tell the relay to drop a phone. So a new phone cannot pair while the old phone's app keeps its socket open. A revoked phone also keeps the room's only phone slot until it disconnects.

The user decided on 2026-12-15 on a full handover keyed to the one-time pairing secret. Only the phone that holds the QR code's secret can take over the room. Nobody else can push the current phone out. This is TASK-360.17, split out of TASK-360.6.

During a handover, the desktop's "Allow this phone?" dialog must show which phone is taking over the room, so the user can tell the new phone from the old one before allowing it. The dialog already shows the name from `Hello.name` (TASK-360.6), but the phone core sends none yet. The user moved this part here from TASK-360.6.

## What Changes

- **Phone relay id from the secret.** The phone's relay id becomes the first 16 bytes of SHA-256(`pi-remote-phone-id-v1\n` || the 16-byte pairing secret), as unpadded base64url (22 characters). One function in `pi-remote-protocol` computes it for the phone core, the desktop bridge and the Rust test phone.
- **Relay `admit`.** An authenticated desktop can send `{"type":"admit","phone":"<id>","ms":<n>}`. For `ms` milliseconds (at most 300000), a phone with that id that connects replaces the connected phone. The old phone is closed with 4403 `another phone connected`. Every other phone id is still refused with 4403. The relay keeps the admit only in the desktop socket's attachment, never in storage.
- **Relay `drop`.** An authenticated desktop can send `{"type":"drop","phone":"<id>"}`. The relay closes the connected phone with the new close code 4410 `dropped` when its id matches, and the desktop gets `phone-left`.
- **Relay version.** `ready` gets `"version":2`.
- **Desktop bridge.** It sends `admit` for the pairing code's phone id while the code is valid and unused, also after a relay reconnect. It saves that id with the phone's record. On Revoke it sends `drop` with the saved id. A relay whose `ready` has no `version` makes Settings show "Relay out of date", and pairing still works while the room is free.
- **Phone core.** `pi-remote-core` derives its relay id from the secret instead of asking for 16 random bytes. `Event::Pair` gets the device name from the shell, and the core sends it in `Hello` when it pairs, so the Allow dialog names the phone that takes over.
- **Deploy.** The hosted relay at `wss://pi-relay.kirsteins.me` is redeployed through the Cloudflare MCP tools. The smoke script gets admit, handover and drop steps. The README records the live run with the bundle's SHA-256, and a test checks that the record matches the current bundle.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `relay`: admit and drop, close code 4410, `version` in `ready`, the storage check with admit and drop, and a deployed-run record tied to the current bundle.
- `remote-client-core`: the relay id comes from the pairing secret, and the device name goes in `Hello` at pairing (a new requirement).
- `desktop-remote-bridge`: the bridge admits the pairing phone and drops a revoked phone.
- `desktop-phone-pairing`: a newly paired phone takes over the room, Revoke drops the phone at once, and an old relay shows "Relay out of date".

## Impact

- `apps/relay`: `src/worker.ts`, `src/limits.ts`, `scripts/smoke.mjs`, `test/relay.test.mjs`, `test/deploy.test.mjs`, `test/wrangler-dev.mjs`, `README.md`. The hosted Worker `pi-relay` gets a new script version with no migration.
- `crates/pi-remote-protocol`: the phone id function, `Accepted::phone_id`, a `sha2` dependency, `README.md`.
- `crates/pi-remote-core`: the pairing steps, `Event::Pair`, its tests.
- `crates/pi-remote-node`: `bridge.rs`, `io.rs`, the generated TypeScript, `tests/bridge.rs`, `examples/test_phone.rs`.
- `apps/desktop`: the `outdated` status in the owner, the state contract, Settings and the message catalogs; the test helpers and `tests/core/phone-pairing.spec.ts`.
- Compatibility: an old desktop never sends admit or drop and gets the old behaviour. An old phone core with a random id still pairs while the room is free.
