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
