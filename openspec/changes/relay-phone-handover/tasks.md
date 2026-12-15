## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, messages, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree (it has no `node_modules`). Cargo needs `~/.cargo/bin` on `PATH`; the `node scripts/check-cargo-test.mjs` checks add it themselves.

## 1. Relay: admit, drop and version (Decisions 2 and 3)

- [x] 1.1 In `apps/relay/test/relay.test.mjs`, update `pair()` and every exact comparison of `ready` to the new shape with `"version":2`. Write `a phone the desktop admits takes over the room and no other phone can`, `an admit ends when its time passes or when the desktop admits with ms 0` (with the `admitExpiry` values of its last clause, imported from `../src/limits.ts`) and `drop closes only the matching phone` from their scenarios. Extend `the relay stores no frame contents and no state after everyone leaves` with the admit, handover, drop and rejoin from its scenario, and check both phone ids. See the new tests fail.
- [x] 1.2 Add `ADMIT_MAX_MS`, `admitExpiry` and `CLOSE.dropped` to `limits.ts`, and implement Decision 2 in `worker.ts`. Run `pnpm --filter @pi-gui/relay run typecheck`.
- [x] 1.3 Update `apps/relay/README.md` as in Decision 3.
- [x] 1.4 Run the `Verified by` commands of the five relay scenarios in `specs/relay/spec.md` other than the deployed-run one, and `node plugins/lifecycle/bin/check.mjs apps/relay/test/readme.test.mjs "the readme documents the protocol, the limits, self-hosting and the live run"`. Run all of `pnpm --filter @pi-gui/relay test` except the new deployed-run test. Commit and push.

## 2. Smoke script and the deployed-run check (Decisions 4 and 5)

- [x] 2.1 Extend `apps/relay/scripts/smoke.mjs` with the steps and lines of Decision 4. Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "one command deploys the relay to pi-relay.kirsteins.me"`. It runs the script against the local runtime and must pass.
- [x] 2.2 In `apps/relay/test/deploy.test.mjs`, move the dry-run build into a helper, and write `the deployed run records a live handover smoke run of the current bundle` from its scenario (Decision 5). Run its `Verified by` command and see it fail: the README's last hash is the old bundle's.
- [x] 2.3 Add the `commit` option to `startRelay` in `apps/relay/test/wrangler-dev.mjs` (Decision 6). Commit and push.

## 3. Deploy the hosted relay (Decision 11)

- [x] 3.1 Do steps 1 to 4 of Decision 11 through the Cloudflare MCP tools. Never use `wrangler login` or `wrangler deploy`. If the live smoke fails, stop and report the output to the lead.
- [x] 3.2 Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live handover smoke run of the current bundle"` and the readme check from 1.4. Commit and push.

## 4. Protocol crate: the phone id (Decision 1)

- [x] 4.1 Add `sha2`, `PairingSecret::phone_id` and `Accepted::phone_id`, and update `README.md`. Run all of `cargo test -p pi-remote-protocol`, including `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope` and `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model`.

## 5. Phone core (Decision 9)

- [x] 5.1 Change `pairs_from_a_scanned_code_and_reconnects_from_stored_credentials` and part (d) of `ending_answers_stop_retrying` in `crates/pi-remote-core/tests/pairing.rs` to their scenarios: the fixed ids `WH2zbxNIaypRgFiPHCdroA` and `Jf3CPoTYBrOgApw5lrXhXQ`, no 16-byte random request. Write `the_device_name_reaches_the_desktop_at_pairing` from its scenario. See them fail.
- [x] 5.2 Implement Decision 9. Run the three `Verified by` commands of `specs/remote-client-core/spec.md`, all of `cargo test -p pi-remote-core`, `cargo test -p pi-remote-core --features facet_typegen --test typegen` and `node scripts/check-remote-core-portable.mjs`. Commit and push.

## 6. Bridge (Decision 7)

- [x] 6.1 In `crates/pi-remote-node/tests/bridge.rs`, write `the_admit_follows_the_pairing_code_and_revoke_drops_the_saved_relay_id` from its scenario. Parse each `SendText` as JSON; do not compare text, because the key order is not part of the contract. See it fail.
- [x] 6.2 Implement Decision 7 and regenerate `generated/pi-remote-node.ts`. Change the existing bridge test fixtures to send `ready` with `"version":2` where they expect `Connected`. Run the 6.1 check, all of `cargo test -p pi-remote-node` and `pnpm check:rust`. Commit and push.

## 7. Test phone and helpers (Decisions 6 and 10)

- [x] 7.1 Change `examples/test_phone.rs` as in Decision 10. Change `apps/desktop/tests/helpers/remote-bridge.ts`: the optional `phoneId`, `newTestPhoneIdentity({ derived: true })`, the `commit` option of `startLocalRelay`, and `RELAY_WITHOUT_HANDOVER`. Run `pnpm check:rust`.

## 8. Desktop status (Decision 8)

- [x] 8.1 Add the `outdated` status to the contract, the owner, Settings and both message catalogs. Run `pnpm --dir apps/desktop run typecheck`.

## 9. New desktop scenarios (in `apps/desktop/tests/core/phone-pairing.spec.ts`)

Write each test from its scenario in `specs/desktop-phone-pairing/spec.md`, run its `Verified by` command, fix until it passes, then commit and push.

- [x] 9.1 `a newly paired phone takes over the room and a revoked phone is dropped at once`. Phone A uses `newTestPhoneIdentity()`, Phone B uses `newTestPhoneIdentity({ derived: true })`. Both are interactive phones. Read A's line from `phone.failure`. Take the time of the Revoke click and race B's `failure` against a 5-second timer.
- [x] 9.2 `a relay without handover support shows out of date and still pairs when the room is free`. Start the relay with `startLocalRelay({ commit: RELAY_WITHOUT_HANDOVER })`. Use `expectStatus` with the new text.

## 10. Existing scenarios still pass

- [x] 10.1 Run every `Verified by` command of `openspec/specs/desktop-phone-pairing/spec.md` and `openspec/specs/desktop-remote-bridge/spec.md`, and every `PI_APP_TEST_LANE=core` command of `openspec/specs/desktop-remote-api/spec.md`. All must pass. Fix any test that compared the old test phone close text or `ready` without `version`. Commit and push.

## 11. Finish

- [x] 11.1 Run `openspec validate relay-phone-handover --strict`, `pnpm check`, `pnpm check:rust`, all of `pnpm --filter @pi-gui/relay test`, and every `Verified by` command of this change. Review the diff for dead code, such as `Event::PhoneId` or the 16-byte random step, and duplicate paths. If any file under `apps/relay/src` changed after step 3, redo step 3. Commit and push.
