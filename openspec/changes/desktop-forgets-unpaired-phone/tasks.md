## 1. Relay

- [x] 1.1 Freeze the current relay as a test fixture: copy `apps/relay/wrangler.jsonc` unchanged and every file of `apps/relay/src` of commit `2ff369654` to `apps/relay/test/fixtures/relay-before-unpair/`, the same way `relay-without-handover` is laid out, and export its path from `apps/relay/test/wrangler-dev.mjs` as `RELAY_BEFORE_UNPAIR_DIR`.
- [x] 1.2 Write the failing relay tests in `apps/relay/test/relay.test.mjs`: "a phone's unpair deletes its row and the desktop learns it at once and on its next connect", "a phone not seen for the idle time is forgotten and a connected phone is not" (start the relay with `vars: { PHONE_IDLE_MS: "3000" }`), and "the relay before this change and the new relay share a room's storage both ways" (run the fixture with `startRelay({ dir: RELAY_BEFORE_UNPAIR_DIR, port, persistDir })` and the current relay on the same `port` and `persistDir`; stop the runtime with `stop({ keep: true })` while A is connected, then read `seen` from the room's SQLite file). Update the `ready` helpers in `relay.test.mjs`, `push.test.mjs` and `load.test.mjs` to the new `ready` with `known`, and the table list and the `seen` row check in "the relay stores only the last attested phone's key and drop deletes it".
- [x] 1.3 In `apps/relay/src/limits.ts` add `export const PHONE_IDLE_MS = 2592000000;`. In `worker.ts` implement design decisions 1 to 3: `known` in `ready`, `phoneControl` with `unpair`, `forgetRow`, the `seen` table in `ensureTable`, `touch` and `seenAt`, the refresh on an accepted proof and in `left`, `expire()` in `fetch` and at the top of `control`, and `idleMs()` with the development override.
- [x] 1.4 Update `apps/relay/README.md`: the `ready` line with `known`, the new `known` message, the phone's `unpair` text, the `seen` table in the storage text, the `PHONE_IDLE_MS` row in the Limits table and the development variable in "Develop and test". Change the `ready` check of `apps/relay/scripts/smoke.mjs` to `{ type: "ready", phone: false, known: null, version: 2 }` (design decision 1). Run `pnpm --dir apps/relay test` and `pnpm --dir apps/relay typecheck`.

## 2. Deploy the relay

- [x] 2.1 After every relay check of section 1 passes and is pushed, deploy the relay to `wss://pi-relay.kirsteins.me` as design decision 8 says: dry-run bundle, script update through the Cloudflare MCP tools with the `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`, then the read-back. Never run `wrangler login` or `wrangler deploy`.
- [x] 2.2 Run `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me` and check `RELAY_SMOKE_OK`. Then run `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push` and record in `apps/relay/README.md` `## Deployed run` a new "Update" paragraph: the date, the bundle's SHA-256, the steps, the rollback version id `014ac6b1-df7c-4c24-a7ac-025bd81c1230` with the rollback call from design decision 8, and that smoke output. Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live smoke run of the current bundle in production mode"`.
- [ ] 2.3 If the smoke fails after the upload, roll back at once with the deployment of version `014ac6b1-df7c-4c24-a7ac-025bd81c1230` at 100%, check that `ready` is again `{"type":"ready","phone":false,"version":2}`, and report to the lead.
- [ ] 2.4 Any later change to `apps/relay/src` in this pull request (for example a review fix) needs tasks 2.1 and 2.2 again, so the recorded hash matches the bundle.

## 3. Desktop bridge

- [x] 3.1 Write the failing tests `a_phone_the_relay_does_not_know_is_forgotten_and_gets_no_push` and `the_bridge_keeps_phones_the_relay_knows_or_does_not_report` in `crates/pi-remote-node/tests/bridge.rs`, using the existing rig there.
- [x] 3.2 Implement design decision 4 in `crates/pi-remote-node/src/bridge.rs` (`forget_unknown`, the `ready` and `known` branches of `on_text`). Run `cargo test -p pi-remote-node` and `cargo clippy -p pi-remote-node --all-targets -- -D warnings`.

## 4. Test phone and desktop end to end

- [x] 4.1 Add `--unpair` to `crates/pi-remote-node/examples/test_phone.rs` (design decision 7) and document it in the file's top comment. Add the `unpair?: boolean` option to `startTestPhone` and `runTestPhone` in `apps/desktop/tests/helpers/remote-bridge.ts`.
- [x] 4.2 Write the e2e tests "a phone that unpairs while the desktop is connected disappears from settings at once" and "a phone that unpairs while the desktop is offline is forgotten on the next start" in `apps/desktop/tests/core/phone-pairing.spec.ts`, with a local relay from `startLocalRelay`, like the existing tests there. Run both with their `Verified by` commands and run the whole `phone-pairing.spec.ts` file, so the existing pairing scenarios still pass.

## 5. Phone core (after `ios-glass-ui-and-settings`)

- [ ] 5.1 Merge `jk` into this branch. Check that `crates/pi-remote-core/src/connection.rs` has `pub(crate) fn unpair`. If it does not, because pull request #260 is not merged yet, stop and report to the lead. Do not merge the other change's branch.
- [ ] 5.2 In `crates/pi-remote-core/tests/common/mod.rs` add `pub socket_ops: Vec<SocketOperation>` to `Log`, and push every socket operation to it in `run`, in order. Write the failing test `unpair_tells_the_relay_first_only_on_a_proven_socket` in a new file `crates/pi-remote-core/tests/unpair_relay.rs` (`mod common;`, `paired_online`, `closed`, `advance`, `challenge`). For "before Close", find the index of the `SendText` with `{"type":"unpair"}` and of the `Close` of the same conn in `log.socket_ops`, and assert the text comes first.
- [ ] 5.3 Implement design decision 5 in `crates/pi-remote-core/src/connection.rs` (`relay_proven`, the send in `unpair()`). Run `cargo test -p pi-remote-core` and `cargo clippy -p pi-remote-core --all-targets -- -D warnings`.

## 6. Close

- [ ] 6.1 Run every scenario's `Verified by` command and the baseline checks from `docs/ci-baseline.md` that cover `apps/relay`, `crates/` and `apps/desktop`.
