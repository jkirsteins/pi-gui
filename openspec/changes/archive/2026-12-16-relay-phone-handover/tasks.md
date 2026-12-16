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

## Review fix round 1

Do not change any file under `apps/relay/src`. These fixes touch only tests, test fixtures and lint config, so the bundle hash in the README stays the current one and no redeploy is needed. If you do change `apps/relay/src`, redo section 3.

- [x] R1.1 (finding 1, rule 1: demonstrated defect) Vendor the relay without handover support, so no check needs git history or the network.
  - Create `apps/relay/test/fixtures/relay-without-handover/` with byte-for-byte copies of commit `72412d28`'s files: run `git archive 72412d28 apps/relay/wrangler.jsonc apps/relay/src | tar -x -C /tmp/old-relay` once, then copy `/tmp/old-relay/apps/relay/wrangler.jsonc` and `/tmp/old-relay/apps/relay/src/` (`worker.ts`, `limits.ts`) into the fixture folder. Do not edit them.
  - In `eslint.config.mjs`, add `"apps/relay/test/fixtures/**"` to the first `ignores` list. In `.prettierignore`, add the line `/apps/relay/test/fixtures/`. The fixture is frozen old code, outside `apps/relay/tsconfig.json`.
  - In `apps/relay/test/wrangler-dev.mjs`: remove the `commit` option, the `git archive` call, `codeDir` and its `rmSync` in `stop`, and the `execSync` import. Add the option `dir`: `startRelay({ port, persistDir, dir } = {})` runs `wrangler dev` with `cwd: dir ?? relayDir`. Export `export const RELAY_WITHOUT_HANDOVER_DIR = path.join(relayDir, "test", "fixtures", "relay-without-handover");`. Update the comment above `startRelay` to name `dir`.
  - In `apps/desktop/tests/helpers/remote-bridge.ts`: replace `RELAY_WITHOUT_HANDOVER = "72412d28"` with `export const RELAY_WITHOUT_HANDOVER = join(repoRoot, "apps", "relay", "test", "fixtures", "relay-without-handover");` and the doc comment `/** A copy of the relay code of commit 72412d28, which has no handover support: its ready has no version. */`. In `startLocalRelay`, replace `commit?: string` with `dir?: string` in both option types.
  - In `apps/desktop/tests/core/phone-pairing.spec.ts`, use `startLocalRelay({ dir: RELAY_WITHOUT_HANDOVER })`.
  - Proof that fails before the fix and passes after: make a one-commit clone and run the reviewer's command there, with this worktree's `node_modules` linked in:
    `rm -rf /tmp/shallow && git clone --depth 1 "file://$PWD" /tmp/shallow && ln -s "$PWD/node_modules" /tmp/shallow/node_modules && cd /tmp/shallow && node --input-type=module -e 'import {startRelay, RELAY_WITHOUT_HANDOVER_DIR} from "./apps/relay/test/wrangler-dev.mjs"; const r = await startRelay({dir: RELAY_WITHOUT_HANDOVER_DIR}); const {connectDesktop, relayKey} = await import("./apps/relay/scripts/relay-client.mjs"); const d = await connectDesktop(r.url, relayKey()); const m = await d.nextJson(); console.log(JSON.stringify(m)); d.close(); await r.stop(); process.exit("version" in m ? 1 : 0);'`
    It must print `{"type":"ready","phone":false}` and exit 0. Commit first, because the clone takes only committed files. Before the fix, the old `commit` path fails in this clone with `not a valid object name`.
  - Then run `grep -rn "git archive\|72412d28\"" apps/relay/test apps/desktop/tests`. It must print nothing. Run the `Verified by` command of "a relay without handover support shows out of date and still pairs when the room is free", `pnpm lint` and `pnpm format:check`.

- [x] R1.2 (finding 2, rule 3: missed failure inside the review bar) Make the runtime part of `an admit ends when its time passes or when the desktop admits with ms 0` in `apps/relay/test/relay.test.mjs` show that a 1000 ms admit works before it ends. The scenario text changed; see `specs/relay/spec.md`. Keep the four `admitExpiry` asserts. Replace the runtime part with:
  1. `const { key, desktop, phone: a } = await pair(url);` and new ids `idC`, `idD`, `idB`.
  2. `admit(desktop, idC, 1000); await sleep(200);` then connect C. Assert `await a.closedWithin(1000)` is `anotherPhone`, `await c.nextJson(1000)` is `presence("online")`, and `await desktop.nextJson(1000)` is `{ type: "phone-joined" }`.
  3. `admit(desktop, idD, 1000); await sleep(1500);` then connect D. Assert `await d.closedWithin(1000)` is `anotherPhone`.
  4. `admit(desktop, idB, 60000); admit(desktop, idB, 0); await sleep(300);` then connect B. Assert `await b.closedWithin(1000)` is `anotherPhone`.
  5. `await sleep(500);` then assert `c.socket.readyState` is 1 and `desktop.received` is `[]`.
  - Why it fails before the fix with the reviewer's mutation (the worker ignores positive admits of 1000 ms or less): C is never admitted, so step 2 gets 4403 for C instead of closing A. Prove it: in a scratch copy of `apps/relay`, make `control` in `worker.ts` return early for an admit with `0 < ms <= 1000`, run this test there, and see it fail. Then run the `Verified by` command in the worktree and see it pass.

- [x] R1.3 (finding 3, rule 3: missed failure inside the review bar) Extend `the_admit_follows_the_pairing_code_and_revoke_drops_the_saved_relay_id` in `crates/pi-remote-node/tests/bridge.rs`. The scenario text changed; see `specs/desktop-remote-bridge/spec.md`. Right after the `assert!(drop_at < close_at, ...)` line, and before the second rig, add:
  - `let (conn, _) = connect_of(&out);` (the connection the revoke opened), `rig.feed(BridgeInput::Opened { conn });`, `rig.text(conn, r#"{"type":"challenge","nonce":"n3"}"#);`, `let out = rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);` and `assert!(control_texts(&out).is_empty(), "a used secret is not admitted again");`. Do not move the clock: it is still 100 seconds after `create_pairing`, inside the secret's 300 seconds.
  - Why it fails before the fix with the reviewer's mutation (no `self.admit = None` after the `ms` 0 send in `bridge.rs`): on this `ready`, `admit` still holds the id with 200 seconds left, so the bridge sends `admit` with `ms` 200000. Prove it by removing that line in the worktree, running the `Verified by` command and seeing it fail, then putting the line back and seeing it pass.

- [x] R1.4 (finding 4, rule 3: missed failure inside the review bar) In `apps/relay/test/deploy.test.mjs`, read only the `## Deployed run` section. The scenario text is unchanged.
  - Add `function deployedRunSection(readme)`: find the line `## Deployed run` with `/^## Deployed run$/m`; return the text from the end of that line up to the next line that starts with `## ` (`/^## /m` searched after it), or to the end of the file when there is none. Return `undefined` when there is no such heading.
  - In `the deployed run records a live handover smoke run of the current bundle`, replace `readme.slice(readme.indexOf("\n## Deployed run"))` and its `section.length > 0` assert with `const section = deployedRunSection(readme); assert.ok(section, "README has no Deployed run section");`. Keep the rest.
  - Add the test `the deployed run check reads only the Deployed run section` in the same file. It calls `deployedRunSection` on the string `"## Deployed run\n" + "a".repeat(64) + "\n\n## Unrelated notes\n" + "b".repeat(64) + "\n"` and asserts the result includes `"a".repeat(64)` and does not include `"b".repeat(64)`. Why it fails before the fix: the old slice ran to the end of the file, so the `b` hash, which sits under another heading, was read as the last recorded hash. To see it fail, run the new test against a `deployedRunSection` that returns `readme.slice(readme.indexOf("\n## Deployed run"))`.
  - Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run check reads only the Deployed run section"` and the `Verified by` command of "The recorded run belongs to the current bundle and covers handover".

- [x] R1.5 Commit the spec edits of this round (`openspec/changes/relay-phone-handover/specs/relay/spec.md`, `specs/desktop-remote-bridge/spec.md` and `design.md`) with the fixes. Run `openspec validate relay-phone-handover --strict`, `pnpm check`, all of `pnpm --filter @pi-gui/relay test`, `cargo test -p pi-remote-node`, and every `Verified by` command of this change. Push.

Refuted findings: none. All four are accepted.
