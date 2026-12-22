## 0. Start

- [x] 0.0 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Check that `SUPPORTED_VERSIONS` in `crates/pi-remote-protocol/src/lib.rs` still has `max: 4`. If it is 5 or higher (the change `phone-project-header-actions` also plans version 5), stop and tell the lead: the version numbers of Decision 1 must move up first.
- [x] 0.1 Read `design.md` first. It has the names, fields, texts and file paths. Use them as written.
- [x] 0.2 Run `pnpm install` in this worktree (it has no `node_modules`).
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.4 Testing rule: run only focused checks: the `Verified by` commands, the cargo tests and desktop unit tests named here, and the one focused iOS UI test (`--only`). Never run a whole iOS suite; `ios.mjs test` reuses the worktree's simulator.

## 1. Protocol (Decision 1)

- [x] 1.1 Add `new_thread_options_and_start_uploads_have_the_documented_json` to `crates/pi-remote-protocol/tests/new_thread.rs` and update `overlapping_ranges_agree_on_the_highest_common_version` in `tests/versions.rs`, both from `specs/remote-protocol/spec.md`. See them fail.
- [x] 1.2 Implement Decision 1 in `src/envelope.rs` and `src/lib.rs`. Update every `UploadStart` and `StartThread` literal in the workspace (`cargo build --workspace --tests` lists them). Regenerate the bindings. Update `README.md` and the `readme` test's name list. Run both `Verified by` commands of `specs/remote-protocol/spec.md`, `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope` and `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model`.

## 2. Shared picker lists (Decision 2)

- [x] 2.1 Create `apps/desktop/contracts/model-options.ts`, move `pickerFlags` into `contracts/new-thread.ts`, and update every importer. Run `pnpm --dir apps/desktop exec tsc -p tsconfig.json --noEmit`, `pnpm --dir apps/desktop exec tsc -p tsconfig.electron.json --noEmit` and `pnpm check:architecture`.

## 3. Desktop (Decisions 2 and 3)

- [x] 3.1 Write `new thread options list the desktop picker's models and thinking levels` in `apps/desktop/tests/unit/phone-start.spec.ts`, driving a `PhoneView` with a fake host. See it fail. Implement `newThreadOptionsMessage` and its `PhoneView` route. Run its `Verified by` command.
- [x] 3.2 Write `a phone start with an image, a file, a model and a thinking level starts the thread with all of them` and `a phone start with a bad model, thinking level or attachment is refused and starts nothing`. See them fail. Implement Decision 3 in `request-validation.ts`, `phone-uploads.ts`, `phone-start.ts` and `phone-view.ts`, and update `main.ts` for the new `PhoneViewHost.start` type. Run both `Verified by` commands and the whole `phone-start.spec.ts`, `phone-uploads.spec.ts`, `phone-commands.spec.ts` and `ipc-request-validation.spec.ts`.

## 4. Phone core (Decision 4)

- [x] 4.1 Write `new_thread_options_follow_the_chosen_project` and `a_start_with_attachments_uploads_them_and_then_starts_with_the_picks` in `crates/pi-remote-core/tests/new_thread.rs`. See them fail.
- [x] 4.2 Implement Decision 4 in `effects.rs`, `view.rs`, `app.rs`, `uploads.rs`, `connection.rs` and `demo.rs`. Update the existing `StartThread` event literals in the tests. Regenerate the core's Swift types the way `crates/pi-remote-core/tests/typegen.rs` says. Run both `Verified by` commands and `cargo test -p pi-remote-core`.

## 5. iOS (Decision 5)

- [x] 5.1 Write `testNewThreadAttachmentsModelAndThinking` in `apps/ios/PiUITests/DemoTests+NewThread.swift` from `specs/ios-app/spec.md`.
- [x] 5.2 Implement Decision 5 in `NewThreadSheet.swift`, `ComposerAttachments.swift` and the composer's use of `AttachMenu`. Run `pnpm check:ios`, the `Verified by` command, `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadSheetAndProjectIcons` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerShowsAttachmentsAndUploadProgress`.

## 6. Finish

- [x] 6.1 Run `pnpm check`. Review the diff for unused code and duplicate paths, and push.

## Review fix round 1

No scenario text and no `Verified by` command changes. These are a code fix and test fixes only.

- [x] R1.1 (finding 1, accepted, rule 1: the reviewer's failing test `review_downgrade_hides_previous_picker_options`) Hide New thread options that the current session cannot use.
  - `crates/pi-remote-core/src/app.rs`, `new_thread_view`: replace `let options = self.new_thread_options.as_ref();` with `let options = self.new_thread_options.as_ref().filter(|_| self.offers_new_thread_options());`. Do not clear the stored options; a later v5 session shows them again, and the desktop still checks every pick at start.
  - `apps/ios/Pi/Views/NewThreadSheet.swift`: add `.onChange(of: newThread.models.isEmpty) { _, empty in if empty { model = nil } }` and `.onChange(of: newThread.thinkingLevels.isEmpty) { _, empty in if empty { level = nil } }`, so a hidden menu leaves no pick behind.
  - Test: add `a_v4_reconnect_hides_earlier_new_thread_options` to `crates/pi-remote-core/tests/new_thread.rs`. Pair on v5 with `two_projects()`, send `Event::NewThreadProject { project: "P1" }`, deliver `options("P1")`, and assert the view lists 2 models. Then reconnect to v4 the way `project_icons_load_in_pages_and_survive_thread_switches` does: `shell.closed(1006)`, `shell.advance(500)`, `let mut old = desktop.restarted(); old.versions = VersionRange { min: 1, max: 4 };`, `shell.connect_and_handshake(&mut old)`, `old.read(&shell)`, then deliver `two_projects()`. Assert that `view().new_thread` has empty `models`, empty `thinking_levels`, `default_thinking_level == None` and `can_attach == false`. Before the fix, `models` still holds the 2 rows from the v5 session, so the test fails.
  - Run the new test, both `Verified by` commands of `specs/remote-client-core/spec.md`, `pnpm check:ios` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadAttachmentsModelAndThinking`.
- [x] R1.2 (finding 3, accepted, rule 5: `apps/desktop/tests/AGENTS.md` line 30, "Do not race product calls against wall-clock deadlines") Wait for observable events in `apps/desktop/tests/unit/phone-start.spec.ts`.
  - In `phoneRig`, delete `settle`. Add a bounded poll helper `until(check: () => boolean | Promise<boolean>, what: string)`: up to 400 tries, 5 ms apart, then `throw new Error("timed out waiting for " + what)`. It follows the `answered` helper in `phone-uploads.spec.ts`. Add `uploaded(id)`, which waits for an `upload_result` for `id` and returns it, and `answered(id)`, which waits for a `command_result` for `id` and returns it.
  - Make `upload(...)` async: after the chunk it awaits `uploaded(id)` and asserts `ok: true`. This proves that the refusal test has completed uploads ("c5-0", "c6-0") to drop.
  - Replace each `await rig.settle()` after a `start_thread` with `await rig.answered(id)`.
  - For the final check of the refusal test, replace `expect(await rig.files()).toEqual([])` with `await rig.until(async () => (await rig.files()).length === 0, "no files left")`. The drop deletes files asynchronously, so the test must wait for the cleanup to be seen.
- [x] R1.3 (finding 4, accepted, rule 3: the capped check passed with wrong labels; the review bar covers "the models ... match the desktop picker functions, the size cap") In the test `new thread options list the desktop picker's models and thinking levels`, compare whole rows for the capped answer. Export `MODEL_LABEL_MAX_CHARS` from `apps/desktop/electron/remote/phone-start.ts`, and import it and `cutChars` (`../../electron/remote/phone-questions`) in the test. Replace the model-id comparison with `expect(models).toEqual(all.slice(0, models.length).map((entry) => ({ provider: entry.providerId, model: entry.modelId, label: cutChars(entry.label, MODEL_LABEL_MAX_CHARS) })))`. With the reviewer's "Wrong model label" mutation it fails.
- [x] R1.4 (finding 5, accepted, rule 3: the refusal check passed with a wrong error text; the scenario names exact texts) In the test `a phone start with a bad model, thinking level or attachment is refused and starts nothing`, use `expect(result?.error, id).toBe(error)` for the cases a1, a2, a3, a4, c9, c5 and a7. For a8 and a9 the scenario asks only for a non-empty error, so give those two cases the expected value `undefined` and check `expect(typeof result?.error === "string" && result.error.length > 0, id).toBe(true)`. With the reviewer's "Wrong prefix. Unknown thinking level." mutation it fails.
- [x] R1.5 Run the three `Verified by` commands of `specs/desktop-remote-api/spec.md` and the whole `phone-start.spec.ts` and `phone-uploads.spec.ts`. Commit and push.

Refuted:

- Finding 2 (`phone-uploads.ts:312`, `drop` leaves an in-flight upload): this does not meet rule 2, because it names no reachable trigger. The phone core sends `start_thread` only from `finish_upload`, after the last `upload_result` with `ok` true (`crates/pi-remote-core/src/uploads.rs`). The desktop sends that result only after the file write has finished (`PhoneUploads.complete`). So a start from the core never arrives while one of its own uploads is still receiving or being written. Only a peer that breaks the protocol can send it earlier. Even then, the consequence is not material: the file is removed at the next `upload_start` for another command (`start()` drops the older held uploads) or when the view is disposed (`dispose()`). The composer command path has had the same behaviour since TASK-360.34 (`take` -> `drop(command)`).
- Finding 6 (`tests/new_thread.rs:583`, chunk offsets not checked): this does not meet rule 3. The offset comes from `out.sent` in `on_upload_tick`, and that code is the same for both targets. This pull request did not change it: the diff of `uploads.rs` touches no offset code; only the `thread` field branches on `Target`. The composer test in `crates/pi-remote-core/tests/uploads.rs` (lines 248 to 258) asserts the chunk offsets 0, 48000 and 96000 exactly, so the reviewer's mutation fails there. The review bar for this change names "the upload order and ids with no thread", not chunk offsets, which are existing behaviour.
