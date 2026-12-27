## Why

Today an iPhone that unpairs forgets the desktop only on the phone. The desktop still lists the phone in Settings until the user clicks Revoke, and it may keep sending pushes to the phone's token. The user wants the desktop to forget an unpaired phone by itself.

## What Changes

- The phone core's `Unpair` event first sends the relay the text `{"type":"unpair"}` when its socket is open and proven, then closes the socket. The rest of `Unpair` stays as the change `ios-glass-ui-and-settings` defines it.
- The relay accepts `{"type":"unpair"}` from the proven phone. It deletes the room's `phone` row, as a desktop `drop` does, and closes the phone with 4410 `dropped`.
- The relay tells the desktop which phone it knows. `ready` gains `"known":"<phone id>"` or `"known":null`. While the desktop is connected, the relay sends `{"type":"known","known":null}` when an unpair or an expiry deletes the row.
- The relay stores when the room's phone was last seen, in a new one-row table `seen` next to `phone`. An accepted proof and the proven phone's leaving refresh it. A row whose phone was not seen for 30 days (`PHONE_IDLE_MS`) is deleted when the room wakes. A development relay takes a shorter time from the variable `PHONE_IDLE_MS`, for tests.
- The desktop bridge forgets its saved phones, exactly as Revoke does, when the relay reports a known phone that none of them is. Settings then shows "No phone paired", and pushes stop.
- A relay that sends no `known` field changes nothing on the desktop.
- The Rust test phone gains `--unpair`, which sends the relay `unpair` after its proof.
- The new relay is deployed to the hosted relay `wss://pi-relay.kirsteins.me` from this branch, before the merge, through the Cloudflare MCP tools. It stays compatible with shipped desktops and phones, and a rollback to today's version 12 stays safe.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `relay`: the `unpair` text, the `known` field and message, the last-seen time and the 30-day expiry.
- `desktop-phone-pairing`: the desktop forgets a phone the relay does not know.
- `remote-client-core`: `Unpair` tells the relay first.

## Impact

- `apps/relay/src/worker.ts`, `apps/relay/src/limits.ts`, `apps/relay/README.md`, `apps/relay/scripts/smoke.mjs`, `apps/relay/test/`.
- `crates/pi-remote-node/src/bridge.rs`, `crates/pi-remote-node/examples/test_phone.rs`, `crates/pi-remote-node/tests/bridge.rs`.
- `crates/pi-remote-core/src/connection.rs` and a new core test. This part needs the `Unpair` event of the change `ios-glass-ui-and-settings` (pull request #260) in the base branch `jk` first.
- `apps/desktop/tests/core/phone-pairing.spec.ts`, `apps/desktop/tests/helpers/remote-bridge.ts`.
- The hosted Worker `pi-relay` on the user's Cloudflare account: one script update, no new binding, no migration.
