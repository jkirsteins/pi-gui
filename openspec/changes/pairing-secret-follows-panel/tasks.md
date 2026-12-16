## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree (it has no `node_modules`). Cargo needs `~/.cargo/bin` on `PATH`; the `node scripts/check-cargo-test.mjs` checks add it themselves.

## 1. Bridge: cancel a code and drop leftovers (Decisions 2, 3 and 4)

- [x] 1.1 In `crates/pi-remote-node/tests/bridge.rs`, write `a_cancelled_pairing_code_is_refused_and_its_admit_ends` and `a_new_bridge_drops_pending_pairing_secrets` from their scenarios in `specs/desktop-remote-bridge/spec.md`. Parse each `SendText` as JSON. See them fail.
- [x] 1.2 Add `cancel_pairing` and `clear_pairings` to `DeviceRegistry`. Add `BridgeInput::CancelPairing` and `BridgeOutput::Pairing::phone_id`, and implement Decision 4 in `bridge.rs`. Regenerate `generated/pi-remote-node.ts` with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-node --test generated`. Add `..` to the `BridgeOutput::Pairing` pattern in `pairing_with_ttl` in `tests/bridge.rs`, so it compiles with the new field.
- [x] 1.3 Run both 1.1 checks, all of `cargo test -p pi-remote-node`, all of `cargo test -p pi-remote-protocol`, `node scripts/check-cargo-test.mjs pi-remote-node generated generated_types_match_the_rust_io` and `pnpm check:rust`. Commit and push.

## 2. Validated call (Decisions 6 and 7)

- [x] 2.1 Extend `phone access calls accept only valid values` in `apps/desktop/tests/unit/ipc-request-validation.spec.ts` with the `cancelPhonePairing` values of its scenario. Expect the error text `id must be a pairing code id`. See it fail.
- [x] 2.2 Add `expectPairingId`, the `cancelPhonePairing` channel, the `PiDesktopApi` method, the preload entry, `PhonePairingCode.id`, `RemoteBridgeOwner.createPairing`'s `phoneId` and `RemoteBridgeOwner.cancelPairing`, and the main handlers with the per-window code sets of Decision 6.
- [x] 2.3 Run the scenario's `Verified by` command and `pnpm --dir apps/desktop run typecheck`. Commit and push.

## 3. Settings cancels its code, end to end (Decisions 6, 7 and 8)

- [x] 3.1 Add `pairingSecretOf`, `pendingPairingSecrets` and `openSecondWindow` to `apps/desktop/tests/helpers/remote-bridge.ts`. Write `a pairing code works only while its panel is on screen` in `apps/desktop/tests/core/phone-pairing.spec.ts` from its scenario in `specs/desktop-phone-pairing/spec.md`, with `test.setTimeout(300_000)`. Use `startInteractivePhone` for Phone A and `startTestPhone` with `newTestPhoneIdentity({ derived: true })` and `timeoutMs: 8_000` for each phone that tries a code. Before each tried code, poll `pendingPairingSecrets` until that code's secret is gone. See it fail.
- [x] 3.2 Add `onCancelPhonePairing` in `src/app/secondary-surfaces.tsx` and the `PhoneBlock` changes of Decision 7 in `src/features/settings/settings-phone-section.tsx`.
- [x] 3.3 Run the scenario's `Verified by` command. Run the other tests of `apps/desktop/tests/core/phone-pairing.spec.ts` and `apps/desktop/tests/core/remote-bridge.spec.ts` with the same runner, and `pnpm --dir apps/desktop run typecheck`. Commit and push.

## 4. Close

- [x] 4.1 Run every `Verified by` command of this change once more. Review the diff for dead code and duplicate paths. Commit and push.
