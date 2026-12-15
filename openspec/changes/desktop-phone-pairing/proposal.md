## Why

A phone that can send prompts to agents can run code on the user's Mac. Today there is no pairing UI. A phone that holds a valid pairing secret gets full access at once, with no question to the user. The device registry lives only in memory, so a paired phone is lost at every restart. The relay URL cannot be changed in the app. TASK-360.6 asks for an explicit, revocable way to allow one phone from Settings, and a way to point the desktop at a self-hosted relay.

The user split the relay handover out of this task on 2026-12-15 (TASK-360.17). This change touches only the desktop (main, renderer, preload and the Rust bridge `pi-remote-node`) and the protocol crate. It changes no relay code and no phone core code, and it deploys nothing.

## What Changes

- **Pair a phone.** Settings shows a QR code of the pairing payload and how long it stays valid. A code works once and for at most 5 minutes.
- **Confirm a new phone.** A phone that completes pairing appears in an "Allow this phone?" prompt with its name. The bridge passes nothing from it to main until the user clicks Allow. Decline revokes it. A pending confirmation survives a restart.
- **One phone.** Allowing a new phone revokes the paired phone in the same step, and the prompt says so. Declining keeps the paired phone.
- **Revoke.** Settings shows the paired phone with its name, pairing date and last seen, and a Revoke button. Revoke ends the phone's session in the bridge at once and refuses it from then on.
- **Phone name.** The protocol crate's `Hello` gets an optional `name`, sent inside the encrypted handshake. The bridge strips control characters and keeps at most 64 characters. The desktop shows "Unnamed phone" when no name comes. The generated TypeScript and Swift types are refreshed. The phone core does not send a name yet (TASK-360.17).
- **Relay URL.** Settings has a relay URL field. It defaults to `wss://pi-relay.kirsteins.me`, accepts `wss://` URLs and `ws://` URLs for this Mac only, and restarts the bridge on save. A relay the bridge cannot reach shows "Can't reach the relay" in the section.
- **Saved phones.** The bridge's registry and phone records are saved in `remote-phones.json` with the app's validated atomic writer. A file that cannot be read is never overwritten, and the section says it cannot be read.
- **BREAKING (internal only):** the bridge's `BridgeConfig.registry` and `BridgeOutput::Registry` become `saved` and `Saved`. Main and the bridge ship together, and nothing was saved before, so nothing migrates.

## Capabilities

### New Capabilities

- `desktop-phone-pairing`: the Settings flows (QR code, confirmation prompt, paired phone and Revoke, relay URL and its errors) and the saved phones file, each verified on the real Electron surface.

### Modified Capabilities

- `desktop-remote-bridge`: the bridge holds a new phone until it is confirmed, confirms, revokes and replaces phones, saves its phones, reports an unreachable relay, and the renderer gets four more validated calls.
- `remote-protocol`: `Hello` carries an optional phone name to the desktop.

## Impact

- `crates/pi-remote-protocol`: `envelope.rs`, `handshake.rs`, `lib.rs`, the generated TypeScript and Swift files, and `README.md`.
- `crates/pi-remote-node`: `io.rs`, `bridge.rs`, the generated TypeScript, `tests/bridge.rs` and `examples/test_phone.rs`.
- `apps/desktop`: the remote owner and a new saved phones file module, the store, state contract, IPC, preload, validation, Settings and a new prompt. There is a new renderer dependency, `uqr`. The tests get a new dev dependency, `jsqr`, plus new and updated Electron end-to-end tests.
- Not touched: `apps/relay`, `crates/pi-remote-core`, the hosted relay.
