## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, types, texts and file paths. Use them as written. Do not touch `apps/relay/` or `crates/pi-remote-core/`. If a test there fails, stop and report it to the lead.
- [x] 0.3 Cargo needs `~/.cargo/bin` on `PATH`. The `node scripts/check-cargo-test.mjs` checks add it themselves. Run `pnpm install` once in the worktree if `node_modules` is missing.

## 1. Protocol crate: the phone name (Decision 1)

- [x] 1.1 In `crates/pi-remote-protocol/tests/pairing.rs`, write `the_phone_name_reaches_the_desktop_in_the_handshake` from the remote-protocol scenario. Compare the two first messages byte for byte with the same keys, secret and seed. Check `serde_json::to_value(&hello)` has no `name` key. See it fail to compile.
- [x] 1.2 Add `Hello::name`, `initiate_with_name`, `Accepted::name` and `DeviceRegistry::known_devices`, and export `initiate_with_name`. Regenerate the TypeScript and Swift files with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Update `README.md` as in Decision 1.
- [x] 1.3 Run the 1.1 check, `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope`, `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model`, all of `cargo test -p pi-remote-protocol`, all of `cargo test -p pi-remote-core`, and `node scripts/check-remote-core-portable.mjs`. Commit and push.

## 2. Bridge: saved phones, the gate, revoke and unreachable (Decisions 3 to 8)

- [x] 2.1 Change `io.rs` and add `SavedPhones` to `bridge.rs` as in Decision 3. Replace `Registry` with `Saved` everywhere, including `apps/desktop/electron/remote/bridge-messages.ts`. Change `tests/bridge.rs`: `config()` takes `saved: Option<String>`, and `registry_knowing` returns `serde_json::to_string(&SavedPhones { registry, ..Default::default() })`. Regenerate `generated/pi-remote-node.ts` with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-node --test generated`.
- [x] 2.2 Extend `a_phone_pairs_and_later_reconnects_from_the_reported_registry` to the modified scenario: check `expires_in_ms` 300000, and add a second rig with `pairing_ttl_ms: Some(2000)` whose payload is used after the clock moves 2001 ms. Implement the TTL. Run `node scripts/check-cargo-test.mjs pi-remote-node bridge a_phone_pairs_and_later_reconnects_from_the_reported_registry` and `node scripts/check-cargo-test.mjs pi-remote-node bridge a_replayed_handshake_does_not_count_as_a_connected_phone`. Commit and push.
- [x] 2.3 Write `a_new_phone_is_held_until_it_is_confirmed` from its scenario. Build the starting saved phones with phone A paired through `respond()` and a `PhoneRecord` for A. Phone B uses `initiate_with_name` with the name `"Ana's\u{7} iPhone\n"` followed by 100 `x`. Check the outputs exactly as the scenario lists them. See it fail.
- [x] 2.4 Implement Decision 4 (holding and confirming), Decision 6 (`clean_name`) and Decision 7 (last seen). Run the 2.3 check. Commit and push.
- [x] 2.5 Write `a_revoked_phone_is_cut_off_and_refused` from its scenario. For "in the same step", check that the outputs of the one `Revoke` input hold `Phone { connected: false }`, `Close { conn: old }`, `Connect { conn: old + 1, .. }` and `Saved`. See it fail.
- [x] 2.6 Implement Decision 5 and the "newer awaiting phone revokes the older" rule. Run the 2.5 check.
- [x] 2.7 Implement Decision 8 (`Unreachable`). Add no new cargo test for it; the Electron relay URL scenario checks it. Run all of `cargo test -p pi-remote-node` and `pnpm check:rust`. Commit and push.

## 3. Test phone (Decision 12)

- [x] 3.1 In `crates/pi-remote-node/examples/test_phone.rs`, add `--name`, start a new handshake on every `desktop online`, subscribe again or print `PHONE_READY` again after it, and update the usage comment. Run `pnpm check:rust`. Commit and push.

## 4. Main: saved phones file and owner (Decision 9)

- [x] 4.1 Write `apps/desktop/electron/remote/remote-phones-file.ts`.
- [x] 4.2 Change `RemoteBridgeOwner` and its wiring in `main.ts`: the loadPhones, savePhones, setPhones and pairingTtlMs options; the `"unreadable"` status; write-then-show; restart on a relay URL change; `createPairing`, `confirmPhone` and `revokePhone`; and the `PI_APP_TEST_PAIRING_TTL_MS` read in test mode only. Remove the in-memory `registry` field. Map `unreachable` in `RELAY_STATUS_TO_PHONE_ACCESS`.

## 5. State, IPC and validation (Decision 10)

- [x] 5.1 In `apps/desktop/tests/unit/ipc-request-validation.spec.ts`, rename the test `phone access accepts only a boolean` to `phone access calls accept only valid values`, and extend it to the modified scenario for `expectRemoteRelayUrl` and `expectPhoneKey`. See it fail.
- [x] 5.2 Add the state fields, the four IPC channels, the preload methods, the validators, the handlers and `DesktopAppStore.setRemoteRelayUrl`. The store gets `setPhoneAccessPhones(...)` for the owner. `phoneAccess.relayUrl` comes from `phoneAccessSettings().relayUrl`. Run `pnpm check:architecture && pnpm test:guards && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ipc-request-validation.spec.ts -g "phone access calls accept only valid values"`. Commit and push.

## 6. Renderer (Decision 11)

- [x] 6.1 Add `uqr@0.1.3` to `apps/desktop` dependencies. Write `settings-phone-section.tsx`, `phone-pairing-code.tsx` and `phone-confirm-dialog.tsx`, render the dialog from `App.tsx`, and add the message keys to `en.ts` and `zh-CN.ts`. Run `pnpm --dir apps/desktop run typecheck`.

## 7. Existing desktop scenarios still pass

- [x] 7.1 Add `jsqr@1.4.0` to the root dev dependencies. Add the helpers of Decision 12 to `apps/desktop/tests/helpers/remote-bridge.ts`. In `remote-bridge.spec.ts` and `remote-api.spec.ts`, call `allowAwaitingPhone` after each first pairing of a test phone. A non-interactive phone with `--pair` must be started with `startTestPhone`, then allowed, then awaited.
- [x] 7.2 Run every scenario command of the `desktop-remote-bridge` and `desktop-remote-api` specs that starts with `PI_APP_TEST_LANE=core`, and the unit commands of `desktop-remote-api`. All must pass. Commit and push.

## 8. New desktop scenarios (in `apps/desktop/tests/core/phone-pairing.spec.ts`)

Write each test from its scenario in `specs/desktop-phone-pairing/spec.md`, run its `Verified by` command, fix until it passes, then commit and push. Each test starts its own local relay with `startLocalRelay` and a profile whose ui-state has `remoteRelayUrl` set to that relay, except 8.5, which starts with a new profile.

- [x] 8.1 `a pairing code shows its payload and expiry and works once`. Launch with `PI_APP_TEST_PAIRING_TTL_MS=15000`. Read the code with `readPairingCode` and pass that exact text to the test phones; the first phone reaching the prompt proves it holds this desktop's relay URL, room id and key. Use `--timeout-ms 4000` for the phones that must give up.
- [x] 8.2 `a new phone gets access only after the user allows it, also across a restart`. Use the `createRemotePairing` test hook for the payload. "Today's date" is `window.evaluate(() => new Date().toLocaleDateString())`.
- [x] 8.3 `settings shows the paired phone and revoke cuts it off for good`. Rename the thread with the same hook that `remote-api.spec.ts` uses. Record the received count at the click, and check no message was added after it.
- [x] 8.4 `allowing a new phone replaces the paired phone, and declining keeps it`.
- [x] 8.5 `the relay url can be changed and an unreachable relay is shown`. Get a free closed port by listening on port 0 and closing the server.
- [x] 8.6 `a saved phones file that cannot be read is never overwritten`. Write the file before launch. Compare bytes with `Buffer.equals`, and list the profile folder for `remote-phones.json*`.

## 9. Finish

- [x] 9.1 Run `openspec validate desktop-phone-pairing --strict`, `pnpm check`, `pnpm check:rust` and every `Verified by` command of this change. Review the diff for dead code, such as anything left of the in-memory registry, and duplicate paths. Commit and push.

## Review fix round 1

All ten findings are accepted. Each task names its blocking rule. Do the tasks in this order. Run each named check and see it fail before the fix, except where the task says it cannot fail first. Then fix, run it again, commit and push. Commit the spec and design edits of this round (`specs/*/spec.md`, `design.md`, this section) with RF1.1.

- [x] RF1.1 **Restart waits for pending saves (finding 1, rules 1 and 2).**
  - Test first, in `apps/desktop/tests/unit/remote-bridge-owner.spec.ts`. Write a new test, "a restart waits for the saved phones the old bridge is still writing". Do not change `rig()`; build its own owner in the test.
    - The fake `savePhones` stores its argument in a variable `disk` only when a test-held promise `releaseSave` resolves.
    - `loadPhones` returns `disk`.
    - `settings()` returns a `relayUrl` variable the test changes.
    - `loadIdentity` resolves at once.
    - The fake child records every `postMessage` argument per launch and keeps the `onMessage` callback.
  - Test steps:
    - Call `sync()`, settle, and deliver from child 1 a `{ type: "saved", content: { saved: JSON.stringify({ registry: EMPTY, phone: RECORD_A }) } }` output. `EMPTY` is `{ known: [], revoked: [], pairings: [] }`, and `RECORD_A` is a valid `PhoneRecord` with a 43-character canonical key. Release that save and settle.
    - Deliver a second `saved` from child 1 with `{ registry: EMPTY }` and no phone. This is the revoke. Do NOT release it yet.
    - Change `relayUrl`, call `sync()`, settle twice.
    - Expect no second launch yet. Release the save, settle, and expect exactly one second launch.
    - Its `start` config's `saved` must parse to `{ registry: EMPTY }` with no `phone`.
  - Before the fix it fails, because launch 2 happens at once with `RECORD_A`.
  - Fix in `apps/desktop/electron/remote/remote-bridge-owner.ts`, `start()`: put `await this.saveQueue;` right before the `loadPhones` call, inside the same `try`. `saveQueue` never rejects, because every step catches.
  - Verify with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/remote-bridge-owner.spec.ts`.
- [x] RF1.2 **Never restore a phone from the backup (finding 2, rules 2 and 4: a revoked phone gets access back).**
  - In `apps/desktop/electron/remote/remote-phones-file.ts`, replace `readRemotePhones` so it no longer calls `readJsonWithBackup`:
    - `readFile(remotePhonesPath(dir), "utf8")`.
    - On `ENOENT`, return `undefined`. Rethrow any other read error.
    - Otherwise run `decodeRemotePhonesFile(JSON.parse(text))`. A parse error and a validator error both throw.
  - Remove the now-unused `readJsonWithBackup` import. Writes keep `writeFileAtomicQueued`.
  - Test: extend `a saved phones file that cannot be read is never overwritten` in `apps/desktop/tests/core/phone-pairing.spec.ts` with the two new WHEN/THEN pairs of the reworded scenario.
    - For "P has paired and been allowed", reuse the pairing steps of the test `a new phone gets access only after the user allows it, also across a restart`: `createRemotePairing`, `startTestPhone` with `pair: true`, `allowAwaitingPhone`, and wait for `PHONE_OK`.
    - "The bytes of both files are unchanged": read both with `readFile` before launch and after quit, and compare with `Buffer.equals`.
    - The existing check "no other file whose name starts with `remote-phones.json`" must run before any `.bak` exists. So do the steps in this order: cut-off, switch off and on, quit, check files; version 2; empty registry; then delete `remote-phones.json`, start, pair and allow P, quit; then the `.bak` steps and the removal steps.
  - It fails before the fix, because the backup is used and the bridge starts.
  - Verify with the scenario's command.
- [x] RF1.3 **The validator uses the bridge's rules (findings 3 and 4, rule 2).**
  - In `remote-phones-file.ts`, add `function isCanonicalBase64Url(value: unknown, bytes: number): boolean`. It returns `typeof value === "string" && Buffer.from(value, "base64url").length === bytes && Buffer.from(value, "base64url").toString("base64url") === value`. Rust's `data-encoding` refuses non-canonical trailing bits; the spike in this round showed `...AAB` is refused and `...AAA` accepted.
  - Add `decodeRegistry(value)`. It throws `remote-phones.json has an invalid registry` unless all of these hold:
    - `value` is a plain object.
    - `known` and `revoked` are arrays whose every item passes `isCanonicalBase64Url(item, 32)`.
    - `pairings` is an array of plain objects whose `secret` passes `isCanonicalBase64Url(secret, 16)` and whose `expires_at_ms` passes `isCount`.
  - Extra keys are allowed, as serde allows them.
  - Use `decodeRegistry` in place of the `isPlainObject(saved.registry)` check. Keep `registry: Record<string, unknown>` in the returned type.
  - In `decodeRecord`, replace `value.name.length <= NAME_MAX` with `[...value.name].length <= NAME_MAX`. This counts code points, as Rust's `chars()` does.
  - Tests:
    - The `{"version":1,"saved":{"registry":{}}}` step of the reworded saved-file scenario covers finding 3. Before the fix the bridge starts and shows "Stopped unexpectedly".
    - The reworded scenario `a new phone gets access only after the user allows it, also across a restart` covers finding 4. Its name N is `"Ana's iPhone" + "\u{1F4F1}".repeat(52)`; in TypeScript, `"Ana's iPhone" + "\u{1F4F1}".repeat(52)`. Pass it as `name` to `startTestPhone`, and check `dialog` and Settings with `toContainText(N)`. Before the fix, main drops the `saved` output, so no dialog shows.
  - Also update every existing fixture in `phone-pairing.spec.ts` and the unit tests that writes `"registry":{}` for a valid file to use the full empty registry.
  - Verify with both scenario commands.
- [x] RF1.4 **Save and use only the scheme and host of the relay URL (finding 5, rule 2).**
  - In `apps/desktop/electron/application/app-store.ts`, change `relayUrlProblem(value)` to `relayUrlOf(value: string): string | undefined`.
    - It returns `undefined` on every problem it finds today.
    - Otherwise it returns `${url.protocol}//${url.host}`. An empty query or fragment, such as `ws://localhost?`, and spaces around the URL are accepted and dropped by this form.
  - In `setRemoteRelayUrl`: `const normalized = relayUrlOf(url); if (normalized === undefined) return this.withError(...)`. Then `this.remoteRelayUrl = normalized`. Delete the `url.replace(/\/$/, "")` line.
  - Test: in `the relay url can be changed and an unreachable relay is shown`, type `` ` ${relay.url}? ` `` (a space, the URL, `?`, a space) for the local relay step. After the restart, assert `toHaveValue(relay.url)`.
  - It fails before the fix: the bridge gets an invalid socket URL, and the field keeps the spaces.
  - Verify with the scenario's command.
- [x] RF1.5 **Unreachable survives a wake (finding 6, rule 1).**
  - Test first, in `crates/pi-remote-node/tests/bridge.rs`: `the_relay_stays_unreachable_until_ready`, following the new scenario.
    - Use `Rig::new("wss://relay.test", None)`, `Start`, and `closed(1)`. Expect `Status { Connecting }` in the start outputs and no Unreachable yet.
    - Fire the retry timer, then `closed(2)`. That output holds `Status { Unreachable }`.
    - Feed `Resume`, fire the retry timer if one is pending, and `closed` the third connection. None of these outputs holds any `Status`.
    - Fire the retry timer, then `Opened`, `challenge` and `ready` on the fourth connection. Expect `Status { Connected }`. Then `closed` gives `Status { Reconnecting }`.
    - Queue random bytes `0u32` before each close, as the backoff test does.
  - Fix in `crates/pi-remote-node/src/bridge.rs`:
    - Add the field `unreachable: bool`, `false` in `new`.
    - In `lost()`, right after `self.failures += 1`: `if !self.ever_connected && self.failures >= 2 { self.unreachable = true; }`.
    - `waiting_status()` checks `ever_connected` (Reconnecting), then `self.unreachable` (Unreachable), then Connecting.
    - `Resume` keeps resetting `failures`, for the backoff.
  - Verify with `node scripts/check-cargo-test.mjs pi-remote-node bridge the_relay_stays_unreachable_until_ready` and all of `cargo test -p pi-remote-node`.
- [x] RF1.6 **The QR check reads the screen (finding 7, rule 3).**
  - In `apps/desktop/tests/helpers/remote-bridge.ts`, rewrite `readPairingCode(window)`:
    - `const png = await image.screenshot();`
    - Then `window.evaluate(async (dataUrl) => { ... }, "data:image/png;base64," + png.toString("base64"))`. In the page: create an `Image`, set `src`, `await img.decode()`, draw it on a canvas of `img.naturalWidth` x `img.naturalHeight` with `drawImage`, and return `{ width, height, data: Array.from(getImageData(...).data) }`.
    - Then decode with `jsQR` as now.
  - Delete the path-parsing code. The scenario text does not change; it already says the code is read from the panel's pixels.
  - Prove the check: temporarily set the path's `fill` to `#fff` in `phone-pairing-code.tsx`, build, run the scenario command, and see it fail at "the pairing code decodes". Undo the change.
  - Verify with `a pairing code shows its payload and expiry and works once`.
- [x] RF1.7 **The confirmed session itself sends several subscribes (finding 8, rule 3).**
  - In `a_new_phone_is_held_until_it_is_confirmed`, after `fresh.sign_in()` and opening B's session in the fresh bridge, send three frames in place of the one `subscribe`, and expect `vec![]` for each, in this order:
    - `Subscribe { thread: Some("T") }`
    - `PageRequest { thread: "T", before: 5 }`
    - `Subscribe { thread: None }`
  - The existing assertion that the confirm hands main exactly one message, `subscribe` with no thread, stays. This matches the reworded scenario.
  - Prove it by temporarily keeping the first subscribe (`held.get_or_insert`) and seeing the test fail. Undo.
  - Verify with `node scripts/check-cargo-test.mjs pi-remote-node bridge a_new_phone_is_held_until_it_is_confirmed`.
- [x] RF1.8 **The no-name bytes are pinned to the code before this change (finding 9, rule 3).**
  - In `crates/pi-remote-protocol/tests/pairing.rs`, test `the_phone_name_reaches_the_desktop_in_the_handshake`, replace the last part (`plain`, `none` and the `Hello` JSON check) with:
    - phone `StaticKeypair::from_private([3; 32])`, desktop `StaticKeypair::from_private([2; 32])`, secret `PairingSecret([5; 16])`, versions `VersionRange { min: 1, max: 1 }`, seed `[9; 32]`;
    - `initiate(...)` and `initiate_with_name(..., None, ...)` with these inputs;
    - `assert_eq!(HEXLOWER.encode(&plain), PRE_NAME_FIRST_MESSAGE)` and the same for `none`, with `use data_encoding::HEXLOWER;` (`data-encoding` is already a normal dependency of the crate, so tests can use it).
  - Add the constant `const PRE_NAME_FIRST_MESSAGE: &str = "9a901e98b74b375182a19f0c732aba9d2cff0fb949ca9ab04cfda8143228455cc8eb3bb8f8061e9378e72606cd83c70dcd29a873c40003f254258047c938f467d54e32030b4a5276fc697b27da44ed17dda5f8063d9535c64624328069edffc0908db162e3e0ff0f2a4f10e60666f2ca5daad76ca30a0127d6204824e272aec1632b1262496ceb8f78235bb34ffc75a97960365f29452a5abd04209f3c3fe5d59c7f6bcf5d4c087b";`, with the comment `// initiate() at jk 0f0f7a89, before Hello had a name.`
  - The designer recorded this value with the crate from `git archive 0f0f7a89`, and the current branch gives the same bytes, so the test passes without a code change.
  - Prove it by temporarily appending a space to the unnamed `Hello` JSON in `initiate_with_name` and seeing the test fail. Undo.
  - Verify with `node scripts/check-cargo-test.mjs pi-remote-protocol pairing the_phone_name_reaches_the_desktop_in_the_handshake`.
- [x] RF1.9 **Build the test phone before the code's lifetime starts (finding 10, rule 5: `apps/desktop/tests/AGENTS.md`, "Do not race product calls against wall-clock deadlines").**
  - In `a pairing code shows its payload and expiry and works once`, call `await buildTestPhone()` as the first statement of the test, before `profileWithRelay()`.
  - Import `buildTestPhone` from the helpers.
  - This cannot fail first on a warm build; it removes the build from the timed window.
  - Verify with the scenario's command after `cargo clean -p pi-remote-node --release`, so the build is cold.
- [x] RF1.10 Run `openspec validate desktop-phone-pairing --strict` and every `Verified by` command of this change. Commit and push. Report to the lead that the contract changed (see the designer's report) and that the lead must run `amend_contract`.

Refuted findings: none.

## Review fix round 2

All three findings are accepted. Each task names its blocking rule. For each one, write or change the test first, run it and see it fail, then fix, run it again, commit and push. Commit the spec and design edits of this round with RF2.1.

- [x] RF2.1 **Saves no longer depend on the backup file (finding 1, rule 1).**
  - Why: after round 1 the reader ignores `remote-phones.json.bak`, but `writeFileAtomicQueued` still reads it. A missing primary plus a bad `.bak` gives "no saved phones" on read and "Cannot overwrite invalid saved data" on every write. The fix makes the writer use the same file and rules as the reader, so the two cannot disagree.
  - Test first, in `a saved phones file that cannot be read is never overwritten` (`apps/desktop/tests/core/phone-pairing.spec.ts`). After the existing removal step (primary removed, valid `.bak`, P refused), add the new WHEN/THEN pair of the scenario:
    - Quit, and assert `remote-phones.json` does not exist.
    - Write `{"version":1,"saved":` into `remote-phones.json.bak`, and start again.
    - Get a payload with `createRemotePairing`, and start a test phone named "Phone Q" with `pair: true`.
    - Expect the dialog "Allow this phone?" to contain "Phone Q".
    - Then read the file with `remotePhonesFile(userDataDir)`, and expect `saved.awaiting.name` to be "Phone Q".
    - Before the fix, the save fails, so no dialog shows.
  - Fix in `apps/desktop/electron/remote/remote-phones-file.ts`. Replace the body of `writeRemotePhones` with:
    ```ts
    await readRemotePhones(userDataDir); // throws when the existing file does not read or check: never overwrite it
    await writeFileAtomic(
      remotePhonesPath(userDataDir),
      `${JSON.stringify(decodeRemotePhonesFile(file))}\n`,
    );
    ```
    - Import `writeFileAtomic` from `@pi-gui/catalogs/node/atomic-write`, as `remote-identity.ts` does.
    - Remove the `writeFileAtomicQueued` import.
    - Change nothing else. The owner's `saveQueue` already makes its writes one at a time, and it is the only caller.
  - Run `pnpm check:architecture`.
  - Verify with the scenario's command, and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/remote-bridge-owner.spec.ts`.
- [x] RF2.2 **Unreachable counts failures that Resume does not reset (finding 2, rule 1).**
  - Test first, in `crates/pi-remote-node/tests/bridge.rs`, `the_relay_stays_unreachable_until_ready`. Rewrite it to the reworded scenario:
    - Start, then `closed(1)`. The outputs so far hold `Status { Connecting }` and no `Unreachable`.
    - Feed `Resume`; its outputs hold no `Status`.
    - Close the connection that `Resume` asked for. That output holds `Status { Unreachable }`.
    - Feed `Resume` again (no `Status`), and close that connection (no `Status`).
    - Fire the retry timer, then `Opened`, `challenge` and `ready` on the next connection: `Status { Connected }`.
    - Then `closed`: `Status { Reconnecting }`.
    - Take each connection's `conn` from its `Connect` output with `connect_of`. Queue `0u32` random bytes before each close.
    - Before the fix, the second close gives no Unreachable, because `Resume` reset `failures`.
  - Fix in `crates/pi-remote-node/src/bridge.rs`:
    - Replace the field `unreachable: bool` with `failed_before_ready: u32` (0 in `new`). Nothing resets it.
    - In `lost()`, replace the `unreachable` lines with `if !self.ever_connected { self.failed_before_ready += 1; }`, placed before `self.failures += 1`.
    - `waiting_status()` returns `Reconnecting` if `ever_connected`, else `Unreachable` if `failed_before_ready >= 2`, else `Connecting`.
    - `failures` stays the backoff counter only, and `Resume` keeps resetting it.
  - Verify with `node scripts/check-cargo-test.mjs pi-remote-node bridge the_relay_stays_unreachable_until_ready` and all of `cargo test -p pi-remote-node`.
- [x] RF2.3 **A relay URL whose scheme and host are over 200 bytes is refused (finding 3, rule 2).**
  - Test first, in `the relay url can be changed and an unreachable relay is shown`. After the `ws://relay.example` step, add the scenario's new step:
    - Type `"wss://" + Array(4).fill("a".repeat(42) + "\u00e9").join(".")` and click "Save relay URL".
    - Expect the section to show "The relay URL is too long.", and `remoteBridge(harness).relayUrl` to be `wss://pi-relay.kirsteins.me`.
    - Before the fix it is saved without an error.
  - Fix in `apps/desktop/electron/application/app-store.ts`:
    - Change `relayUrlOf` to return `{ readonly url: string } | { readonly error: string }`.
    - Every current `undefined` becomes `{ error: "Use a wss:// relay URL. ws:// works only for this Mac." }`.
    - After building `const url = \`${parsed.protocol}//${parsed.host}\``, return `{ error: "The relay URL is too long." }`when`Buffer.byteLength(url, "utf8") > 200`, else `{ url }`.
    - In `setRemoteRelayUrl`, use `if ("error" in check) return this.withError(check.error);` and store `check.url`.
    - In `phoneAccessSettings()`, set `relayUrl` with this rule: run `relayUrlOf(this.remoteRelayUrl ?? DEFAULT_REMOTE_RELAY_URL)`; use its `url` when it has one, else `DEFAULT_REMOTE_RELAY_URL`. This means a URL saved in ui-state by another route, such as a hand edit, also never reaches the bridge over 200 bytes.
  - Add no renderer message key. The existing "Use a wss://" error is not a key either; the action helper shows the store's `withError` text inline as it is.
  - Verify with the scenario's command.
- [x] RF2.4 Run `openspec validate desktop-phone-pairing --strict`, `pnpm check`, `pnpm check:rust` and every `Verified by` command of this change. Commit and push. Tell the lead that the contract changed in this round and that `amend_contract` is needed.

Refuted findings: none.
