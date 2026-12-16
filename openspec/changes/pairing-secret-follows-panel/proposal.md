## Why

A pairing secret lives for 5 minutes after the user clicks "Pair a phone". Today it stays valid after the user closes the QR panel, leaves Settings or closes the window. The bridge also saves pending secrets in `remote-phones.json`, so a secret still works after a quit and a restart. While it works, the relay also admits its phone id, so a phone with that secret can take over the relay room. Someone who photographed the QR code can use it after the user is done with it.

The user decided the rule on 2026-12-16 (TASK-360.18): a pairing secret is valid only while its QR code is on screen in the current app run.

## What Changes

- **Cancel a code.** The bridge gets a new input `cancel_pairing` with the code's phone id (the relay id derived from the secret). It removes that pending secret. When the relay admit is for that id, it ends it with `{"type":"admit","phone":"<id>","ms":0}`. Nothing else changes: a used or unknown id does nothing, and paired and awaiting phones stay.
- **The code carries its id.** The bridge's `pairing` output and the renderer's `PhonePairingCode` get the phone id.
- **The panel cancels its code.** Settings calls a new `cancelPhonePairing(id)` when the panel goes away: Close, a new code that replaces it, and leaving Settings.
- **Main cancels a closed window's codes.** Main keeps the ids of the codes each window made, and cancels them when that window closes.
- **No secret survives a restart.** A starting bridge drops every pending secret of the saved phones it is given, and reports the saved phones without them.

Out of scope: the relay worker, the Allow prompt, Revoke, the expiry time and the iOS app.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-remote-bridge`: the bridge cancels a pairing secret on request and drops leftover secrets at start; the renderer gets one more validated call, `cancelPhonePairing(id)`.
- `desktop-phone-pairing`: a pairing code works only while its panel is on screen in the current app run.

## Impact

- `crates/pi-remote-protocol/src/registry.rs`: two public methods to remove pending secrets.
- `crates/pi-remote-node`: `src/io.rs`, `src/bridge.rs`, the generated `generated/pi-remote-node.ts`, `tests/bridge.rs`.
- `apps/desktop`: `contracts/ipc.ts`, `contracts/desktop-state.ts`, `electron/preload.ts`, `electron/ipc/register-desktop-ipc.ts`, `electron/ipc/request-validation.ts`, `electron/remote/remote-bridge-owner.ts`, `src/app/secondary-surfaces.tsx`, `src/features/settings/settings-phone-section.tsx`, `tests/helpers/remote-bridge.ts`, `tests/core/phone-pairing.spec.ts`, `tests/unit/ipc-request-validation.spec.ts`, `tests/unit/remote-bridge-owner.spec.ts`.
- Compatibility: an old `remote-phones.json` with pending secrets still reads; the secrets are dropped at start.
