## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the messages, close codes, names, file paths and the order of the checks. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree (it has no `node_modules`). Cargo needs `~/.cargo/bin` on `PATH`; the `node scripts/check-cargo-test.mjs` checks add it themselves.
- [x] 0.4 Never install, launch or uninstall anything on any device but Ji17 (UDID `00008150-0014343E0E82401C`). Never run `wrangler login` or `wrangler deploy`.

## 1. Relay: proofs, storage and limits (Decisions 1 to 8)

- [x] 1.1 Add `@peculiar/x509` `1.14.0` (exact) as a devDependency of `@pi-gui/relay`. Write `apps/relay/scripts/app-attest.mjs` (Decision 8). Extend `connectPhone` and `connectDesktop` in `apps/relay/scripts/relay-client.mjs`, and `startRelay` in `apps/relay/test/wrangler-dev.mjs` with `production` and `testRoot` (Decisions 7 and 8).
- [x] 1.2 In `apps/relay/test/relay.test.mjs`, make `pair()` admit and prove the phone (development attest). Update every existing test whose phone now needs a proof or a stored key, following the scenario texts in `specs/relay/spec.md`. Write the new tests from their scenarios: `an admitted phone attests and joins and later joins again with assertions`, `bad or unadmitted attestations are refused with attestation invalid or not admitted`, `missing, invalid, replayed and unpaired proofs are refused with their own reasons`, `a room forwards nothing until a phone has proven itself`, `only a development relay accepts the development proof and a test root`, `the message rate counts per attested device across reconnects`, `the relay stores only the last attested phone's key and drop deletes it` (replaces the old storage test; read rows with `node:sqlite`), and rename `drop closes only the matching phone` to `drop closes only the matching phone and deletes its key`. See the new and changed tests fail.
- [x] 1.3 Write `apps/relay/src/attest.ts` (Decision 4) with `APPLE_ROOT` from Apple's PEM (check its SHA-256 fingerprint). Add the seven close codes to `CLOSE` in `limits.ts`. Change `apps/relay/src/worker.ts` for Decisions 1, 2, 3, 5, 6 and 7. Change the relay `dev` script to `wrangler dev --var RELAY_MODE:development`. Run `pnpm --filter @pi-gui/relay run typecheck`.
- [x] 1.4 Run every `Verified by` command in `specs/relay/spec.md` except the real-fixture one (`attest.test.mjs`), the readme one and the two `deploy.test.mjs` ones, and the other relay tests (`pnpm --filter @pi-gui/relay test` minus those). Commit and push.

## 2. Smoke script, deploy test and relay docs (Decisions 13 and 15)

- [x] 2.1 Rewrite `apps/relay/scripts/smoke.mjs` for the steps and lines of Decision 13. In `apps/relay/test/deploy.test.mjs`, extend `one command deploys the relay to pi-relay.kirsteins.me` (no `vars`, the `dev` script, the smoke run against `startRelay({ production: true, testRoot })`), and rename and rewrite the deployed-run test to `the deployed run records a live smoke run of the current bundle in production mode`. Run the first test; it must pass. The second must fail until task 7.
- [x] 2.2 Update `apps/relay/README.md` (Decision 15) and `apps/relay/test/readme.test.mjs` (test renamed to `the readme documents the protocol, the limits, App Attest, self-hosting and the live run`, with the new terms and the `apps/ios/README.md` check). Write the simulator pairing section of `apps/ios/README.md` now. Update `crates/pi-remote-protocol/README.md` and `docs/remote-architecture.md`. Run the readme check. Commit and push.

## 3. Phone core (Decision 10)

- [x] 3.1 Teach the fake relay in `crates/pi-remote-core/tests/common/mod.rs` to send a challenge and to answer the App Attest effect. Write `pairing_attests_a_new_key_and_later_connections_assert` and `without_app_attest_the_core_sends_the_development_proof` in `tests/pairing.rs`, and `relay_refusals_end_the_pairing_and_proof_errors_retry` in `tests/connection.rs`, from their scenarios. See them fail.
- [x] 3.2 Implement Decision 10. Run the three `Verified by` commands of `specs/remote-client-core/spec.md`, all of `cargo test -p pi-remote-core`, `cargo test -p pi-remote-core --features facet_typegen --test typegen` and `node scripts/check-remote-core-portable.mjs`. Commit and push.

## 4. Test phone, bridge and desktop tests (Decision 12)

- [x] 4.1 Change `crates/pi-remote-node/examples/test_phone.rs` and `apps/desktop/tests/helpers/remote-bridge.ts` (Decision 12). Extend `a_revoked_phone_is_cut_off_and_refused` in `crates/pi-remote-node/tests/bridge.rs` with the D and E steps of its scenario in `specs/desktop-remote-bridge/spec.md`; see it fail. Implement the Decline rule in `revoke` in `bridge.rs` (Decision 12). Do not change `confirm`. Run its check, `node scripts/check-cargo-test.mjs pi-remote-node bridge the_admit_follows_the_pairing_code_and_revoke_drops_the_saved_relay_id`, all of `cargo test -p pi-remote-node` and `pnpm check:rust`.
- [x] 4.2 Change `phoneConfirm.replaces` in `apps/desktop/src/i18n/messages/en.ts` (Decision 12). Update `apps/desktop/tests/core/phone-pairing.spec.ts` to the four scenarios in `specs/desktop-phone-pairing/spec.md`: rename the test `allowing a new phone replaces the paired phone, and declining keeps it` to `allowing a new phone replaces the paired phone, and declining removes both` and rewrite it. Drop `{ derived: true }` and `phoneId` from every caller of the helpers. Run the four `Verified by` commands, the rest of `phone-pairing.spec.ts` and `apps/desktop/tests/core/remote-bridge.spec.ts`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/i18n.spec.ts`, and `node apps/desktop/scripts/check-packaged-remote-bridge.mjs`. Commit and push.

## 5. iOS shell and signing (Decision 11)

- [x] 5.1 Write the `signing` command in `apps/ios/scripts/ios.mjs`. Run it and see it fail. Change `project.yml`, add `Pi/Pi.entitlements`, set `ios_architectures = ["arm64"]` in `crates/pi-remote-core/boltffi.toml`, and add `rustup target add aarch64-apple-ios` to `build()`. Run `node apps/ios/scripts/ios.mjs signing` and `node apps/ios/scripts/ios.mjs build`.
- [x] 5.2 Write `Pi/Shell/AppAttest.swift` and the `.attest` case in `CoreShell.swift`. Run `node apps/ios/scripts/ios.mjs build`, `node apps/ios/scripts/ios.mjs guardrails` and the `Verified by` command of the scenario "The simulator app pairs, follows a thread and reconnects" in `openspec/specs/ios-app/spec.md` (it now proves the simulator's development proof end to end). Commit and push.

## 6. Recorder (Decision 9)

- [x] 6.1 Write `Pi/Shell/AppAttestRecorder.swift` (inside `#if DEBUG`), the switch in `PiApp.swift`, and the `record-app-attest` command in `apps/ios/scripts/ios.mjs`. Add the `signing` and `record-app-attest` commands and the new "Signing" text to `apps/ios/README.md`. Run `node apps/ios/scripts/ios.mjs build` and `node apps/ios/scripts/ios.mjs guardrails`.
- [x] 6.2 Write `apps/relay/test/attest-harness/` and `apps/relay/test/attest.test.mjs` with the test `the attestation and assertions recorded on a real iPhone verify against Apple's root`. Check its flips and time shift against a fixture you build yourself with the test authority (do not commit that). It fails until the real fixture exists. Commit and push.

## 7. Record on Ji17, then deploy (Decisions 9 and 14)

- [x] 7.1 Run `node apps/ios/scripts/ios.mjs record-app-attest --device 00008150-0014343E0E82401C`. Signing, install and copy need no user. If it exits 3 (`Locked`), or the launch fails because the developer is not trusted, STOP and report to the lead, word for word: "Please unlock your iPhone Ji17 and keep it unlocked for about one minute. If the phone says the developer is not trusted, open Settings > General > VPN & Device Management > Apple Development: Janis Kirsteins and tap Trust. Tell me when it is unlocked. It worked when the phone shows 'App Attest fixture recorded'." Then run the command again.
- [x] 7.2 Check that `apps/relay/test/fixtures/app-attest.json` holds no private key, no device name and no UDID. Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/attest.test.mjs "the attestation and assertions recorded on a real iPhone verify against Apple's root"`. Commit and push.
- [x] 7.3 Deploy through the Cloudflare MCP tools as in Decision 14, steps 1 to 4. If the live smoke fails, stop and report its output to the lead. Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live smoke run of the current bundle in production mode"` and the readme check. Commit and push.

## 8. Finish

- [x] 8.1 Run every `Verified by` command of this change, `pnpm --filter @pi-gui/relay test`, `pnpm typecheck` and `pnpm lint`. Review the diff for unused code (for example the removed `--phone-id`), duplicate paths and unsafe escapes. If any relay code changed after task 7.3, repeat 7.3. Commit and push.

## Review fix round 1

Read `## Review fix round 1` in `design.md` first. It names the exact edits.

- [x] R1.1 Finding 1 (Rule 1): extend `drop closes only the matching phone and deletes its key` with the 4446 step and see it fail. Clear the matching admit in the `drop` branch of `control()` in `apps/relay/src/worker.ts`. Update README protocol item 7. Run its `Verified by` command.
- [x] R1.2 Finding 2 (Rule 1): add the `"dev":false` and `"dev":null` steps to `only a development relay accepts the development proof and a test root` and see them fail. Change `Proof`, `parseProof()` and `prove()` as written. Update the README check table. Run its `Verified by` command.
- [x] R1.3 Finding 3 (Rule 3): rewrite `a room forwards nothing until a phone has proven itself` so the phone connects before the desktop authenticates. Confirm it fails with the mutation `this.clients("phone").length > 0` in the `ready` reply, then revert the mutation. Run its `Verified by` command.
- [x] R1.4 Commit the spec edits in `openspec/changes/relay-app-attest/specs/relay/spec.md` with these fixes. Run `pnpm --filter @pi-gui/relay run typecheck`, `pnpm --filter @pi-gui/relay test` (except the deployed-run test) and the readme check. Commit and push.
- [ ] R1.5 Redeploy the hosted relay as in Decision 14, steps 1 to 4, through the Cloudflare MCP tools. Never `wrangler login` or `wrangler deploy`. Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live smoke run of the current bundle in production mode"`. Commit and push.
