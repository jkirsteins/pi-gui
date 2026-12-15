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
