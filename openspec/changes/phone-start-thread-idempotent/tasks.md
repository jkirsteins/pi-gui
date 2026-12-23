## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Protocol version 7 (Decision 5)

- [x] 1.1 In `crates/pi-remote-protocol/tests/versions.rs`, change `overlapping_ranges_agree_on_the_highest_common_version` to its scenario in `specs/remote-protocol/spec.md` (range 1 to 7, version 7, `START_RETRY_SINCE_VERSION` is 7). See it fail.
- [x] 1.2 In `crates/pi-remote-protocol/src/lib.rs`, set `SUPPORTED_VERSIONS` to 1 to 7 and add `START_RETRY_SINCE_VERSION`. Give the range 1 to 7 and the meaning of version 7 in `crates/pi-remote-protocol/README.md`.
- [x] 1.3 Change the tests that Decision 5 lists in `pairing.rs`, `screen.rs` and `project_header.rs` exactly as it says. Run both `Verified by` commands of `specs/remote-protocol/spec.md`, then `cargo test --no-fail-fast -p pi-remote-protocol -p pi-remote-core -p pi-remote-node`.

## 2. Desktop answer memory (Decisions 2 and 3)

- [x] 2.1 Write `a repeated start id starts one thread and every repeat gets its answer` in `apps/desktop/tests/unit/phone-start.spec.ts` and `a start repeated on a new phone connection gets the first start's answer` in `apps/desktop/tests/unit/phone-view.spec.ts`, from their scenarios in `specs/desktop-remote-api/spec.md`. Hold each start on a promise the test resolves. Give each fake host `takeAttachments` and `dropAttachments` like `fakeStart` does. In the view test, override `start.startThread` of `fakeHost(...)` and wait for the answer before you read `sent`. Use only the ids the scenarios name. See them fail.
- [x] 2.2 Implement Decision 2 in `apps/desktop/electron/remote/phone-start.ts`.
- [x] 2.3 Run both scenarios' `Verified by` commands, the two existing `desktop-remote-api` phone start commands, all of `apps/desktop/tests/unit/phone-view.spec.ts` and `pnpm typecheck`.

## 3. Phone core (Decisions 1 and 4)

- [x] 3.1 In `crates/pi-remote-core/tests/new_thread.rs`, change `a_start_sends_the_choices_and_opens_the_new_thread`, `a_refused_start_shows_the_error_and_opens_nothing` and `a_start_with_attachments_uploads_them_and_then_starts_with_the_picks` to their scenarios in `specs/remote-client-core/spec.md`. Take each expected id from the 16-byte entry of `shell.log.randoms`. Write `a_start_pending_at_a_connection_loss_is_sent_again_with_the_same_id` and `a_pending_start_is_given_up_when_the_core_stops_reconnecting_or_the_desktop_is_too_old`. For the incompatible case, set `desktop.versions` to `VersionRange { min: 8, max: 8 }` while the desktop is offline. For the old desktop, use `VersionRange { min: 1, max: 6 }`. See them fail.
- [x] 3.2 Implement Decision 1 in `crates/pi-remote-core/src/app.rs`, `crates/pi-remote-core/src/effects.rs` and `crates/pi-remote-core/src/uploads.rs`.
- [x] 3.3 Implement Decision 4 in `crates/pi-remote-core/src/connection.rs` and `app.rs`.
- [x] 3.4 Run the five `Verified by` commands of `specs/remote-client-core/spec.md`, `cargo test -p pi-remote-core` (the demo and typegen tests too) and `cargo clippy -p pi-remote-core --all-targets`.

## 4. Close

- [x] 4.1 Run `pnpm check`. Review the diff for unused code (for example `command_counter` use in starts) and simplify.

## Review fix round 1

- [x] R1.1 (finding 1, rule 1: demonstrated by the reviewer's failing test "review 225: a fresh legacy start may reuse c1") Remember only version 7 ids. In `apps/desktop/electron/remote/phone-start.ts`, add next to `answers`: `const RETRY_START_ID = /^s-[A-Za-z0-9_-]{22}$/;`. In `handlePhoneStart`, right after the id length check, write `const retry = RETRY_START_ID.test(id);` and change the lookup to `const known = retry ? answers.get(id) : undefined; if (known) return known;`. After `const answer = launch();`, add `if (!retry) return answer;` before `answers.set(id, answer);`. Keep the eviction loop as it is. The test is the new last step of `a repeated start id starts one thread and every repeat gets its answer` (R1.3). It fails before the fix because the second "c1" gets the first answer and its fake records no start.
- [x] R1.2 (finding 2, rule 1: demonstrated by the reviewer's test "review 225: missing uploads do not evict accepted starts") The fix is in the contract, not the code. The requirement said "a start that reached `startThread`", but the code stores the answer as soon as the checks pass, before `takeAttachments`. That is the right design: storing later would let a repeat that comes while `takeAttachments` runs start a second time. The requirement now says "passed its checks" (see `specs/desktop-remote-api/spec.md`). Change no code for this finding. Do not add the reviewer's test.
- [x] R1.3 (finding 3, rule 3: with `MAX_REMEMBERED_STARTS` at 2 the check still passed) Rewrite `a repeated start id starts one thread and every repeat gets its answer` in `apps/desktop/tests/unit/phone-start.spec.ts` to the reworded scenario in `specs/desktop-remote-api/spec.md`. Add the helper ``const R = (name: string) => `s-${name.padStart(22, "0")}`;`` (pad at the start; padding at the end makes R(fill-1) equal R(fill-10)). Use R(...) for every id of that test. After the 100 fill ids, send R(fill-0) again and expect no new start, then R(repeat-a) and expect one new start. Add the last step with two fresh `fakeStart()` hosts: "c1" for P1 with text "First", then "c1" for P2 with text "Second", and expect one start on each host and an `ok` answer for each. Before the fix of R1.1 this last step fails. With the fix it passes, and setting `MAX_REMEMBERED_STARTS` to 99 or 101 makes the R(fill-0) step or the R(repeat-a) step fail.
- [x] R1.4 In `apps/desktop/tests/unit/phone-view.spec.ts`, change the id of `a start repeated on a new phone connection gets the first start's answer` from "view-a" to `s-0000000000000000view-a`, as its reworded scenario says. Without this change, R1.1 makes it fail (the id is no longer remembered).
- [x] R1.5 Commit `specs/desktop-remote-api/spec.md`, `design.md` and this file with the fix. Run both `Verified by` commands of `specs/desktop-remote-api/spec.md`, all of `apps/desktop/tests/unit/phone-start.spec.ts` and `apps/desktop/tests/unit/phone-view.spec.ts`, and `pnpm typecheck`.

## 5. Version 8 after jk took version 7 (Decisions 5 and 6)

- [ ] 5.1 Commit the openspec edits of this round first, before the merge: the restored `openspec/changes/phone-start-thread-idempotent/`, the removed `openspec/changes/archive/2026-12-23-phone-start-thread-idempotent/`, and the three main specs set to `jk`'s text. Then run `git fetch origin jk && git merge origin/jk`. Never rebase. The three main specs then match `jk` on both sides and merge without conflict.
- [ ] 5.2 Resolve the conflicts in `crates/pi-remote-protocol/README.md`, `src/lib.rs` and `tests/versions.rs` as Decision 5 says: keep `jk`'s `THREAD_MODEL_SINCE_VERSION = 7` and its README text, set `SUPPORTED_VERSIONS` to 1 to 8 and `START_RETRY_SINCE_VERSION` to 8, and make `overlapping_ranges_agree_on_the_highest_common_version` match its scenario.
- [ ] 5.3 Change `pairing.rs`, `screen.rs`, `project_header.rs` and `new_thread.rs` in `crates/pi-remote-core/tests` as Decision 5 says. The version 8 spike found no other test that fails at version 8.
- [ ] 5.4 Run every `Verified by` command of `specs/remote-protocol/spec.md` and `specs/remote-client-core/spec.md`, then `cargo test --no-fail-fast -p pi-remote-protocol -p pi-remote-core -p pi-remote-node`, `cargo clippy -p pi-remote-core --all-targets` and `pnpm check`. Commit and push.
- [ ] 5.5 Before the merge, archive the change again with `openspec archive phone-start-thread-idempotent --yes`, check that the three main specs now hold the version 8 text, and commit and push.

