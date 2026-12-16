## Context

TASK-360.6 and TASK-360.17 built phone pairing. Today:

- `BridgeInput::CreatePairing` in `crates/pi-remote-node/src/bridge.rs` adds a 16-byte secret to `saved.registry` (`DeviceRegistry::add_pairing`) with a 5-minute expiry. It sets `self.admit = Some((secret.phone_id(), expiry))` and sends `{"type":"admit","phone":<id>,"ms":<ttl>}` while signed in. On `ready` it sends the admit again with the time left. When a phone pairs with the secret, it sends `admit` with `ms` 0 and clears `self.admit`.
- `DeviceRegistry.pairings` (`crates/pi-remote-protocol/src/registry.rs`) is serialized. Main writes it to `remote-phones.json`, so pending secrets survive a restart. Several secrets can be pending at once. `self.admit` follows only the newest.
- There is no way to cancel a secret. The panel's Close button only hides it (`onClose={() => setCode(undefined)}` in `apps/desktop/src/features/settings/settings-phone-section.tsx`).

The user decided the rule on 2026-12-16: a pairing secret is valid only while its QR code is on screen in the current app run. The cases: the Close button, a new "Pair a phone" code that replaces the panel, leaving Settings, and closing the window. A restart drops every leftover secret. Paired, connected and awaiting phones are never affected. The user (through the workflow) asked to reword the acceptance criteria of TASK-360.18 to this rule.

## Goals / Non-Goals

**Goals:** the rule above, with an Electron end-to-end check of each case, one of them across a restart.

**Non-Goals:** any change to the relay worker, the Allow prompt, Revoke, the expiry time or the iOS app.

## Decisions

### 1. A code is named by its phone id

The renderer and main name a code by its phone id: `PairingSecret::phone_id()`, 22 unpadded base64url characters. The relay already sees this id, and it is a hash, so it reveals nothing about the secret. The renderer never sends the secret or the payload back.

### 2. Registry methods (`crates/pi-remote-protocol/src/registry.rs`)

Add two public methods to `DeviceRegistry`:

```rust
/// Removes the pending secrets whose phone id is `phone_id`. True when one was removed.
pub fn cancel_pairing(&mut self, phone_id: &str) -> bool

/// Removes every pending secret.
pub fn clear_pairings(&mut self)
```

`cancel_pairing` uses `self.pairings.retain(|p| p.secret.phone_id() != phone_id)`.

### 3. Bridge input and output (`crates/pi-remote-node/src/io.rs`)

- `BridgeInput` gets `CancelPairing { phone: String }`, with the doc line `/// The phone id of a pairing code to cancel.` Its JSON is `{"type":"cancel_pairing","content":{"phone":"<id>"}}`.
- `BridgeOutput::Pairing` gets `phone_id: String`, with the doc line `/// The phone id of the secret.` Update the doc of `Pairing` to mention it.
- Regenerate `generated/pi-remote-node.ts` with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-node --test generated`.

### 4. Bridge behaviour (`crates/pi-remote-node/src/bridge.rs`)

- `CreatePairing`: put `phone_id: id.clone()` in the `Pairing` output. Nothing else changes.
- `CancelPairing { phone }`:

  ```rust
  self.saved.registry.cancel_pairing(&phone);
  if self.admit.as_ref().is_some_and(|(admit, _)| *admit == phone) {
      self.admit = None;
      if self.authed {
          self.send_admit(&phone, 0, &mut out);
      }
  }
  ```

  The usual check at the end of `handle` reports the saved phones when the registry changed. A used or unknown id changes nothing and gives no output. The paired phone, the awaiting phone, the session and the connection are not touched.

- `Bridge::new`: compute `reported_saved` from the loaded saved phones first, then call `saved.registry.clear_pairings()`. So the first `handle` call (`Start`) reports the saved phones without the old secrets when there were any, and main rewrites `remote-phones.json`. `self.admit` starts as `None`, so the new bridge sends no admit.
- Cancel while not signed in: the bridge clears `self.admit` and sends nothing. The relay keeps an admit only on the desktop socket it came from (spike 2), and a reconnect opens a new socket, so no admit is left at the relay.
- In the "new code" case, the new code's `admit` replaces the old one at the relay, because the relay holds one admit per desktop socket. The later cancel of the old code finds `self.admit` set to the new id, so it sends no `admit` with `ms` 0. This is right: the old id is no longer admitted.

### 5. Races

- The bridge handles one input at a time. A phone's handshake and a cancel for the same code arrive in some order. If the handshake comes first, the phone pairs and awaits Allow, and the cancel does nothing. If the cancel comes first, the handshake is refused. Both follow the rule.
- When a phone pairs, the panel closes because a phone awaits (the existing effect `if (awaiting) setCode(undefined)`). That close sends a cancel for a used code, which does nothing.
- The user can leave Settings, or close the window, before `createPhonePairing` returns. Decisions 6 and 7 cancel such a code as soon as it arrives.

### 6. Main (`apps/desktop/electron`)

- `remote/remote-bridge-owner.ts`:
  - `createPairing()` resolves `{ payload, expiresInMs, phoneId }`, with `phoneId` from `output.content.phone_id`.
  - Add `cancelPairing(phoneId: string): void`. It posts `{ type: "input", input: { type: "cancel_pairing", content: { phone: phoneId } } }` to the child. It does nothing when no child runs.
- `ipc/request-validation.ts`: add

  ```ts
  export function expectPairingId(value: unknown): string {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(value)) {
      throw new Error("id must be a pairing code id");
    }
    return value;
  }
  ```

- `ipc/register-desktop-ipc.ts`:
  - `PhonePairingOwner` becomes `createPairing(): Promise<{ payload: string; expiresInMs: number; phoneId: string }>`, plus `cancelPairing(phoneId: string): void`.
  - Next to the phone handlers, add `const pairingCodes = new Map<Electron.WebContents, Set<string>>();` and a function `cancelWindowCodes(sender)` that calls `owners.phonePairing.cancelPairing(id)` for each id of that sender and empties its set.
  - `createPhonePairing` handler: after `createPairing()` returns, when `event.sender.isDestroyed()`, call `cancelPairing(phoneId)` and throw `new Error("The window closed")`. Otherwise, the first time a sender makes a code, create its set and register, as `trackWorkbenchSender` in the same file does: `sender.on("did-start-navigation", (_event, _url, isInPlace, isMainFrame) => { if (isMainFrame && !isInPlace) cancelWindowCodes(sender); })` and `sender.once("destroyed", () => { cancelWindowCodes(sender); pairingCodes.delete(sender); })`. Add the id to the set. Return `{ payload, expiresAt: Date.now() + expiresInMs, id: phoneId }`. Review fix round 1 changes this handler, so that a reload while the code is being made also cancels it.
  - New handler `desktopIpc.cancelPhonePairing`: `windows.windowForSender(event.sender)`, `const id = expectPairingId(rawId)`, remove `id` from the sender's set, then `owners.phonePairing.cancelPairing(id)`. It does not check that the window made the code: a cancel can only remove a pending secret and end the admit for that same id.
- The test hook `createRemotePairing` in `main.ts` stays as it is. Its codes belong to no window, so only a restart or their expiry ends them. The restart step of the end-to-end test uses this.

### 7. Contracts and renderer

- `contracts/desktop-state.ts`: `PhonePairingCode` gets `readonly id: string;` with the doc `/** The code's phone id; pass it to cancelPhonePairing. */`.
- `contracts/ipc.ts`: `desktopIpc.cancelPhonePairing: "pi-gui:cancel-phone-pairing"`. `PiDesktopApi` gets `/** Cancels a pairing code. A used or unknown id does nothing. */ cancelPhonePairing(id: string): Promise<void>;`.
- `electron/preload.ts`: `cancelPhonePairing: (id: string) => ipcRenderer.invoke(desktopIpc.cancelPhonePairing, id) as Promise<void>`.
- `src/app/secondary-surfaces.tsx`: `phoneActions` gets `onCancelPhonePairing: (id: string) => { api.cancelPhonePairing(id).catch(logUnexpectedActionError); }`. No action status: the user sees nothing for it.
- `src/features/settings/settings-phone-section.tsx`:
  - `SettingsPhoneSectionProps` gets `readonly onCancelPhonePairing: (id: string) => void;`, passed to `PhoneBlock`.
  - In `PhoneBlock`, keep the prop in a ref (`const cancelRef = useRef(onCancelPhonePairing); cancelRef.current = onCancelPhonePairing;`), because the prop is a new function on each render.
  - Add `const codeId = code?.id;` and `useEffect(() => { if (!codeId) return; return () => cancelRef.current(codeId); }, [codeId]);`. Its cleanup runs on Close, when a new code replaces the old one, when a phone awaits, and when the block unmounts (leaving Settings, another Settings section, or the bridge stopping).
  - Add `const mounted = useRef(false); useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);`. In the "Pair a phone" click handler, on success: when `mounted.current`, call `setCode(outcome.value)`; else call `cancelRef.current(outcome.value.id)`.

### 8. Tests

- `crates/pi-remote-node/tests/bridge.rs`: `a_cancelled_pairing_code_is_refused_and_its_admit_ends` and `a_new_bridge_drops_pending_pairing_secrets`, as their scenarios say. Use the existing `Rig`, `pairing_of`, `control_texts`, `saved_phones`, `refused` and `open_phone_session` helpers. Parse each `SendText` as JSON; do not compare text.
- `apps/desktop/tests/unit/ipc-request-validation.spec.ts`: extend `phone access calls accept only valid values`.
- `apps/desktop/tests/helpers/remote-bridge.ts`:
  - `pairingSecretOf(payload: string): string`. It base32-decodes (RFC 4648 alphabet, no padding) the text after `PIR:`, and returns bytes 33 to 48 (16 bytes, after the format byte and the 32-byte desktop key) as base64url. Spike 3 showed that this payload layout decodes in the Rust test phone.
  - `pendingPairingSecrets(userDataDir: string): Promise<string[]>`: the `secret` of each entry of `saved.registry.pairings` in `remote-phones.json`.
  - `openSecondWindow(harness: DesktopHarness): Promise<Page>`: sends the Shift+Cmd+N key event to the only `BrowserWindow`, as `openWindowViaShortcut` in `tests/core/multi-window.spec.ts` does. It waits for the new page with `harness.electronApp.waitForEvent("window")` and then until `window.piApp` exists.
- `apps/desktop/tests/core/phone-pairing.spec.ts`: the test `a pairing code works only while its panel is on screen`, as its scenario says. After each cancel, the test polls `pendingPairingSecrets` until the code's secret is gone. The bridge sends the `admit` with `ms` 0 to the relay socket before main gets the saved phones (`bridge-entry.ts` performs outputs in order), so the admit is on its way when the file changes. The phone that tries the code takes longer than that to start.

## Spikes

All spikes ran in `/tmp/spike-360-18`: a copy of `apps/relay` with the `node_modules` of another worktree, plus `test_phone` built in this worktree with `cargo build --locked --release -p pi-remote-node --example test_phone`.

1. **`admit` with `ms` 0 ends the admit.** `node --test --test-name-pattern admit test/relay.test.mjs` passed both tests. In `an admit ends when its time passes or when the desktop admits with ms 0`, a phone whose id was admitted and then admitted with `ms` 0 is closed with 4403 at join, and the phone in the room stays.
2. **A new desktop socket starts with no admit.** Desktop D1 admitted id B for 60 s. A phone A was in the room. D2 signed in to the same room (the relay closes D1). Then a phone with id B joined: closed with 4403 `another phone connected`, and A stayed open. So a restart or a reconnect leaves no admit, and the bridge needs no `ms` 0 admit after a restart.
3. **The test phone shows a refusal at join.** With a phone in the room, `test_phone --pair` with a hand-made `PIR:` payload (base32 of format byte 1, 32 key bytes, 16 secret bytes, room, URL) and no `--phone-id` printed `PHONE_FAIL relay closed 4403 another phone connected`. The phone in the room stayed open. So the end-to-end test can see that a code's admit ended: a phone with that code's derived id cannot take over the room.

Review fix round 1 spikes, in `/tmp/spike-360-18-r1`:

4. **Electron reports a reload as a main-frame navigation.** In Electron 37.10.3, `webContents.reload()` emitted `did-start-navigation` once with `isInPlace` false and `isMainFrame` true, and `isDestroyed()` was false. So main can catch a reload with the listener it already uses, if it registers the listener before the code is made.
5. **The stricter bridge tests catch the reviewer's mutations.** A copy of the crates with the two bridge tests of Review fix round 1 passed on the real code. Each test failed on the mutations: cancel without the `authed` check, cancel without the `live` check, `clear_pairings` that removes only the last secret, and one that removes only the first.

Facts read from the code, not run:

- Leaving Settings unmounts the phone section: `App.tsx` renders `SecondarySurfaces` only while the view is a secondary surface, and "Back to app" calls `switchView("threads")`.
- In test mode, closing the last window quits the app (`window-all-closed` in `main.ts`). So the window case uses a second window.
- The awaiting effect in `PhoneBlock` closes the panel once a phone awaits, so no panel is open while a phone awaits.

## Review bar

The checks prove:

- The bridge logic: a cancel removes only the named pending secret, ends the admit only when it is for that id, sends `ms` 0 only while the current connection is signed in (not while disconnected, and not on a new connection before `ready`), and leaves the paired and awaiting phones. A new bridge drops all of several leftover secrets and reports it.
- The validation of `cancelPhonePairing`'s id: the helper, and main's handler rejecting an invalid id from a window.
- A window that reloads while its code is being made: main cancels that code.
- On the real Electron app with a local relay: each of Close, a new code, leaving Settings and closing a second window cancels the code. The relay refuses that code's phone with 4403 while another phone holds the room, and the bridge refuses it once the room is free. A code made before a quit is refused after the restart. A connected phone keeps its session through all of it, and an awaiting phone is allowed and connects afterwards.

They leave out (accepted risk):

- A main-frame reload after a code was made. Main cancels it through the same function as a closed window, but no check runs it.
- Leaving Settings or closing the window while `createPhonePairing` is still running (Decision 7 and Review fix round 1). No check runs these paths.
- A phone that uses a code at the same moment as a cancel. The bridge's one-at-a-time order decides it (Decision 5); no check forces the timing.
- Two windows with panels at once. Each window's code follows its own panel; no check opens two panels.
- No check looks at the relay after a restart. Spike 2 shows that it holds no admit.
