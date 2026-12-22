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

## Review fix round 2

No scenario text and no `Verified by` command changes. The fixes below are code fixes, each with a new regression test. Every existing scenario stays as written.

- [x] R2.1 (round 1 finding 2, now accepted on the user's decision, rule 2: the trigger is a `start_thread` from a paired peer that arrives while one of its own uploads is still receiving or still being written. The invariant is that a refused start drops its uploads. The consequence is a file held and answered `ok` true after the refusal, which stays in `.incoming` while the connection stays open.) Make `drop(command)` also end the start's upload that is still in flight.
  - `apps/desktop/electron/remote/phone-uploads.ts`, `drop(command?: string)`: after the held entries are filtered, add `if (command !== undefined && this.receiving?.command === command) this.interrupt(this.receiving);`. `interrupt` already sends the one `upload_result` with `ok` false ("<name>: The upload was interrupted. Send again.") and clears `receiving`. Leave the call with no argument (from `start()`) unchanged.
  - Nothing else changes. After `receiving` is cleared, `chunk()` ignores the later chunks. A file write that is in flight finds `this.receiving !== receiving` in `complete()` when it ends, so it removes its waiting file and sends nothing. Each upload is still answered exactly once.
  - Test: add `dropping a command ends its upload that is still arriving or being written` to `apps/desktop/tests/unit/phone-uploads.spec.ts`, using `rig(writeFile)`.
    - Part 1: `upload_start` for "c7-0", command "c7", no thread, kind file, name "a.txt", size 10, then one chunk of 5 bytes. Call `uploads.drop("c7")`. Expect exactly one `upload_result` for "c7-0": `ok` false with the error "a.txt: The upload was interrupted. Send again.". Then send the last chunk of 5 bytes at offset 5, and expect no further `upload_result` for "c7-0".
    - Part 2: the `writeFile` passed to `rig` waits on a gate promise that the test opens, then writes the file. Send `upload_start` for "c8-0", command "c8", no thread, kind file, name "b.txt", size 3, and its one chunk. Wait until `writeFile` has been called. Call `uploads.drop("c8")`, then open the gate. Poll with the spec's bounded `answered` pattern until `remote-uploads/.incoming` holds no file. Expect exactly one `upload_result` for "c8-0", with `ok` false and the interrupted error. Expect `takeForStart("c8", "P1", ["c8-0"])` to give `{ error: "An attachment is missing. Send again." }`.
    - Before the fix, part 1 gets no answer at the drop and an `ok` true answer after the last chunk, and part 2 answers `ok` true. Both fail.
  - Run the new test, the whole `phone-uploads.spec.ts` and `phone-start.spec.ts`, and the three `Verified by` commands of `specs/desktop-remote-api/spec.md`.

- [x] R2.2 (new finding, accepted, rule 2: the trigger is a temporary disconnect while the sheet stays open. The invariant is that the user's model and thinking picks are kept until the project changes or v5 support is confirmed lost. The consequence is that Send silently starts the thread on the defaults.) Move the picks from the sheet's `@State` into the core, so one rule decides when they reset and a Rust test can check it.
  - `crates/pi-remote-core/src/effects.rs`, new events: `PickNewThreadModel { provider: Option<String>, model: Option<String> }` (both `None` means Default) and `PickNewThreadThinking { level: Option<String> }` (`None` means Default). Leave `StartThread` as it is; the shell still passes the picks in it.
  - `crates/pi-remote-core/src/app.rs`: add `new_thread_pick_model: Option<(String, String)>` and `new_thread_pick_thinking: Option<String>` to `Model`. The two events set them; a model is stored only when both `provider` and `model` are `Some`. `choose_new_thread_project` clears both. In `connection.rs` `on_reply`, right after `self.peer_version = Some(session.version())`, clear both when `session.version() < NEW_THREAD_OPTIONS_SINCE_VERSION`. Nothing else clears them, so a disconnect keeps them.
  - `crates/pi-remote-core/src/view.rs`, `NewThreadView` gets `picked_model: Option<NewThreadModelView>` (the row of the shown `models` whose provider and model equal the stored pick, else `None`) and `picked_thinking_level: Option<String>` (the stored level when it is in the shown `thinking_levels`, else `None`). Fill both in `new_thread_view` from the same filtered `options` as round 1, so they hide with the lists and come back with them. Regenerate the core's Swift types.
  - `apps/ios/Pi/Views/NewThreadSheet.swift`: delete `@State private var model` and `@State private var level`, the two `.onChange(of: ...isEmpty)` handlers, and the `model = nil` and `level = nil` lines in `.onChange(of: projectId)`. The menus read `newThread.pickedModel` and `newThread.pickedThinkingLevel`. Each menu row sends `.pickNewThreadModel(provider:model:)` or `.pickNewThreadThinking(level:)`, and the Default rows send `nil`. `send()` passes `newThread.pickedModel?.provider`, `newThread.pickedModel?.model` and `newThread.pickedThinkingLevel`.
  - Test: add `new_thread_picks_survive_a_disconnect_and_reset_on_project_change_or_v4` to `crates/pi-remote-core/tests/new_thread.rs`.
    - Pair on v5 with `two_projects()`, send `NewThreadProject` "P1", deliver `options("P1")`, then send `PickNewThreadModel` "anthropic" / "claude-b" and `PickNewThreadThinking` "low". Expect `picked_model` to be the "claude-b" row and `picked_thinking_level` to be "low".
    - Then `shell.closed(1006)`. Expect `picked_model` to be `None` while offline. Reconnect to a v5 desktop with `desktop.restarted()` and `connect_and_handshake`, and deliver `two_projects()`. Expect `picked_model` to be "claude-b" and `picked_thinking_level` "low" again.
    - Send `NewThreadProject` "P2", then `NewThreadProject` "P1", and deliver `options("P1")`. Expect both picks to be `None`.
    - Pick again, then reconnect to a desktop with `VersionRange { min: 1, max: 4 }`, then reconnect to a v5 desktop and deliver `two_projects()`. Expect both picks to be `None`.
    - Before the fix, the core has no pick state and the test does not compile; the current iOS handlers clear the picks on the first disconnect. With the core rule, the disconnect step keeps them.
  - Run the new test, `cargo test -p pi-remote-core`, `pnpm check:ios`, `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadAttachmentsModelAndThinking` (it still picks Sonnet and "high" and checks the new thread's chips, now through the core) and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadSheetAndProjectIcons`.

- [x] R2.3 Commit and push.

## Review fix round 3

No scenario text and no `Verified by` command changes. This round fixes one test and changes no product code.

- [x] R3.1 (finding accepted, rule 5: `apps/desktop/tests/AGENTS.md` line 30, "Do not race product calls against wall-clock deadlines". Part 1 of the round-2 test uses 20 ms of silence as proof that the late chunk was ignored, but a file upload completes asynchronously.) In `apps/desktop/tests/unit/phone-uploads.spec.ts`, test `dropping a command ends its upload that is still arriving or being written`, change only part 1 (the "c7" case):
  - Upload an image instead of a file: `const image = png(10);`, then `start({ upload: "c7-0", command: "c7", kind: "image", name: "a.png", size: 10 })`, then a chunk of `image.subarray(0, 5)` at offset 0.
  - Call `drop("c7")`. Expect exactly one result: `{ upload: "c7-0", ok: false, error: "a.png: The upload was interrupted. Send again." }`. The `interrupted` helper takes the name as a second argument, or part 1 writes the object inline.
  - Send the chunk `image.subarray(5)` at offset 5. Delete the `setTimeout(resolve, 20)` line. Assert `expect(first.results()).toEqual([...the one interrupted result])` right after `chunk()` returns.
  - Why no wait is needed: for an image, `chunk()` calls `track()` -> `complete()` when the last byte arrives. The image branch of `complete()` (`checkImage`, `held.push`, `succeed`) has no `await`, so a regression that accepts the late chunk sends its `ok` true result before `chunk()` returns, and the assertion right after the call sees it.
  - Proof that the test catches it: in a scratch copy, change the line that R2.1 added to `drop()` so it calls `this.fail(this.receiving.upload, this.receiving.name, UPLOAD_INTERRUPTED)` but keeps `this.receiving`. The assertion right after `drop()` still passes, and the assertion after the last chunk must fail with an extra `ok` true result. Restore the line.
  - Leave part 2 (the gated "c8" file write) unchanged.
  - Run the test, the whole `phone-uploads.spec.ts`, and the three `Verified by` commands of `specs/desktop-remote-api/spec.md`. Commit and push.

## Rebase onto protocol v6

Bring the branch up to date by merging, never by rebasing or force-pushing. The contract now uses version 6 (design.md, decisions 1 and 1a). The change folder is back at `openspec/changes/phone-new-thread-attachments-models/`, and `openspec/specs/` is back to its state before the archive commit `825955f1`. So the main specs take `jk`'s text in the merge with no conflict.

- [x] V6.1 Commit the restored change folder and the four restored main specs (`openspec/specs/{remote-protocol,desktop-remote-api,remote-client-core,ios-app}/spec.md`) as "Unarchive phone-new-thread-attachments-models for protocol v6". Push.
- [x] V6.2 Run `git fetch origin jk && git merge origin/jk`. Resolve the conflicts so that both sides' behaviour stays:
  - `crates/pi-remote-protocol/src/lib.rs`: keep `PROJECT_ACTIONS_SINCE_VERSION = 5`. Set `SUPPORTED_VERSIONS` to `{ min: 1, max: 6 }` and `NEW_THREAD_OPTIONS_SINCE_VERSION` to 6, with doc lines saying version 6. Keep both sides' exports.
  - `crates/pi-remote-protocol/src/envelope.rs`: keep jk's version 5 messages and fields, and change this change's doc notes from "Needs protocol version 5." to "Needs protocol version 6.".
  - `README.md`, and the name list in `tests/readme.rs`: keep both sides' message names, and give this change's messages version 6.
  - `tests/versions.rs`, `overlapping_ranges_agree_on_the_highest_common_version`: write it to the modified scenario in `specs/remote-protocol/spec.md`. The crate's range is 1 to 6. A phone with that range and a desktop with 1 to 5 report 5, and with a desktop of 1 to 4 they report 4. It also asserts the three constants.
  - Generated bindings (`crates/pi-remote-protocol/generated/`, the core's Swift types): do not merge them by hand. Take either side, then regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated` and the core's typegen.
  - `crates/pi-remote-core/src/app.rs` and `view.rs`: keep jk's `OpenNewThread`, `self.header.new_thread_project` and `NewThreadView.project`, next to this change's `new_thread_project`, options, picks and attachments. Every version check of this change uses `NEW_THREAD_OPTIONS_SINCE_VERSION`, not a literal.
  - `apps/ios/Pi/Views/NewThreadSheet.swift`: keep jk's start project (`projectId = newThread.project ?? newThread.projects.first?.id`) and this change's controls. The `.onChange(of: projectId)` that sends `.newThreadProject(project:)` stays.
  - `apps/desktop/electron/remote/phone-start.ts`: keep jk's start flow and `commandResult(id, undefined, { thread: ... })`, with decision 3's checks, `takeAttachments`, `dropAttachments` and picks. `phone-view.ts`: keep both sides' message routes.
  - `apps/desktop/tests/unit/phone-start.spec.ts`: keep jk's version of its tests (jk removed the `startThreadFromPhone` test) and this change's three tests.
- [x] V6.3 Update the version numbers in this change's tests to the reworded scenarios:
  - `crates/pi-remote-protocol/tests/new_thread.rs`: no version literal changes.
  - `crates/pi-remote-core/tests/new_thread.rs`: in `new_thread_options_follow_the_chosen_project` and `a_start_with_attachments_uploads_them_and_then_starts_with_the_picks`, the sessions of "version 5" become version 6 (the crate's own range), and the older-peer sessions become `VersionRange { min: 1, max: 5 }` instead of `max: 4`. In the regression tests from rounds 1 and 2, the older desktop also becomes `max: 5`. Rename `a_v4_reconnect_hides_earlier_new_thread_options` to `an_older_desktop_on_reconnect_hides_earlier_new_thread_options`, and `new_thread_picks_survive_a_disconnect_and_reset_on_project_change_or_v4` to `new_thread_picks_survive_a_disconnect_and_reset_on_project_change_or_older_desktop`.
  - `apps/desktop/tests/unit/phone-uploads.spec.ts`: no change.
- [x] V6.4 Run every `Verified by` command of the four delta specs, the three protocol checks named in task 1.2, `cargo test -p pi-remote-protocol -p pi-remote-core`, the whole `phone-start.spec.ts`, `phone-uploads.spec.ts`, `phone-commands.spec.ts` and `ipc-request-validation.spec.ts`, `pnpm check:ios`, the two focused iOS UI tests of task 5.2, and `pnpm check`. Commit the merge and the fixes, and push.
- [ ] V6.5 Archive the change again as the last commit (`openspec archive phone-new-thread-attachments-models`), and check that the synced `openspec/specs/remote-protocol/spec.md` says versions 1 to 6 and keeps jk's version 5 text. Push.

## v6 review fix round 1

No scenario text and no `Verified by` command changes. Both fixes are code fixes in `crates/pi-remote-core`, each with a new regression test. The reviewer's NOTE about the header-action test's v5 fixture is not planned here; the lead files it as a backlog task.

- [x] W1.1 (finding 1, accepted, rule 1: the reviewer's failing test `review_v5_send_with_a_retained_draft_does_not_silently_stop`) Say why a start with attachments cannot go to an older desktop, instead of doing nothing.
  - `crates/pi-remote-core/src/app.rs`: add `const NEW_THREAD_ATTACH_UNSUPPORTED: &str = "This desktop cannot take attachments for a new thread. Update pi-gui on the desktop, or remove the attachments to start.";`.
  - In `start_thread`, split the first guard. Keep `!self.can_start() || self.starting.is_some() || (text.trim().is_empty() && !attaching) || (attaching && self.uploads.running())` -> `return Command::done();`. Then add: `if attaching && !self.can_attach_to_new_thread() { self.start_error = Some(NEW_THREAD_ATTACH_UNSUPPORTED.into()); return Command::done(); }`. The drafts stay in the New thread part, so the user can remove them with the chips' remove buttons and then start with text alone. Nothing else changes; the sheet already shows `start_error` as `new-thread-error`.
  - Test: add `an_older_desktop_refuses_new_thread_drafts_with_a_reason` to `crates/pi-remote-core/tests/new_thread.rs`.
    - Pair on the crate's range (v6) with `two_projects()`, send `NewThreadProject` "P1", and add the file "n.txt" with `attach_new`.
    - Reconnect to a desktop with `VersionRange { min: 1, max: 5 }` (`shell.closed(1006)`, `shell.advance(500)`, `desktop.restarted()`, `connect_and_handshake`, `read`) and deliver `two_projects()`.
    - Send `start_event("P1", false, false, "Hi")` with no picks. Expect no `start_thread`, `new_thread.error` equal to `NEW_THREAD_ATTACH_UNSUPPORTED`'s text, `pending` false, and "n.txt" still listed.
    - Send `RemoveNewThreadAttachment` for its id and start again with "Hi". Expect one `start_thread` with text "Hi", no model, no thinking level and no attachments.
    - Before the fix, the first start sets no error, so the test fails.
- [x] W1.2 (finding 2, accepted, rule 1: the reviewer's failing test `review_project_chosen_during_v6_resync_gets_options`) Ask for the chosen project's options once the session is fresh, if they were never asked for.
  - `crates/pi-remote-core/src/app.rs`: add `new_thread_options_asked: Option<String>` to `Model`. This is the project of the request that is waiting for its answer.
    - `choose_new_thread_project` sets it to `Some(project)` when it transmits the request, and to `None` when it does not.
    - Storing a `new_thread_options` answer for the chosen project sets it to `None`.
    - `connection.rs` `on_reply` sets it to `None` for every new session, next to the round 2 pick reset.
  - New `fn ask_new_thread_options(&mut self) -> Cmd`. When `self.offers_new_thread_options()`, `self.new_thread_project` is `Some(project)`, `self.new_thread_options` is `None` and `self.new_thread_options_asked` is `None`, it transmits `NewThreadOptionsRequest { project }`, sets `new_thread_options_asked`, and returns the send. Otherwise it returns `Command::done()`. `choose_new_thread_project` keeps its own request as it is.
  - In `handle_message`, the `Message::StateSnapshot` arm: after a snapshot is applied, return `restart.and(self.auto_sections()).and(self.ask_new_thread_options())`.
  - Test: add `a_project_chosen_while_resyncing_gets_its_options_after_the_snapshot` to `crates/pi-remote-core/tests/new_thread.rs`.
    - Pair on v6 with `two_projects()`, send `NewThreadProject` "P1", and deliver `options("P1")`.
    - Reconnect to a v6 desktop (`restarted()` and `connect_and_handshake`, with no snapshot yet), and send `NewThreadProject` "P2". Expect no `new_thread_options_request` while the mirror is stale.
    - Deliver `two_projects()`. Expect exactly one `new_thread_options_request` for "P2". Deliver `options("P2")` and expect the New thread part to list its models.
    - Deliver a second `two_projects()` snapshot. Expect no further request.
    - Before the fix, no request for "P2" is ever sent, so the test fails.
- [x] W1.3 Run both new tests, both `Verified by` commands of `specs/remote-client-core/spec.md`, `cargo test -p pi-remote-core`, `pnpm check:ios` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadAttachmentsModelAndThinking`. Commit and push.
