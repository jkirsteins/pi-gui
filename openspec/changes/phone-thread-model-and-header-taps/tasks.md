## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Check that `SUPPORTED_VERSIONS` in `crates/pi-remote-protocol/src/lib.rs` still has `max: 6`. If it is 7 or higher, stop and tell the lead: the version numbers of Decision 1 must move up first.
- [ ] 0.2 Read `design.md` first. It has the names, fields, texts and file paths. Use them as written.
- [ ] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.
- [ ] 0.4 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.5 Testing rule: run only focused checks: the `Verified by` commands, the cargo tests and desktop unit tests named here, and focused iOS UI tests (`--only`). Never run a whole iOS suite. A cold first iOS run can fail once with "Lost connection to the application"; run it again.

## 1. Protocol (Decision 1)

- [ ] 1.1 Write `thread_model_options_and_picks_have_the_documented_json` in the new `crates/pi-remote-protocol/tests/thread_model.rs` and update `overlapping_ranges_agree_on_the_highest_common_version` in `tests/versions.rs`, both from `specs/remote-protocol/spec.md`. See them fail.
- [ ] 1.2 Implement Decision 1 in `src/envelope.rs` and `src/lib.rs`. Fix every exhaustive `match` on `Message` and `ThreadAction` in the workspace (`cargo build --workspace --tests` lists them). Regenerate the bindings. Update `README.md` (the new names and the supported range 1 to 7) and the `readme` test's name list. Run both `Verified by` commands of `specs/remote-protocol/spec.md`, `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope` `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model` and `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_states_the_compatibility_policy_and_the_supported_range`.

## 2. Desktop (Decisions 2 and 3)

- [ ] 2.1 Write both tests of `specs/desktop-remote-api/spec.md` in the new `apps/desktop/tests/unit/phone-thread-model.spec.ts`, driving a `PhoneView` with the fake host of `phone-fake-host.ts`. See them fail.
- [ ] 2.2 Implement Decisions 2 and 3 in `phone-start.ts`, `phone-view.ts`, `phone-commands.ts`, `request-validation.ts`, `phone-fake-host.ts` and `main.ts`. Run both `Verified by` commands, the whole `phone-commands.spec.ts`, `phone-start.spec.ts`, `phone-view.spec.ts` and `ipc-request-validation.spec.ts`, `pnpm --dir apps/desktop exec tsc -p tsconfig.electron.json --noEmit` and `pnpm check:architecture`.

## 3. Phone core (Decision 4 and the demo part of Decision 6)

- [ ] 3.1 Write `thread_model_options_follow_the_open_thread` and `a_pick_sends_its_command_and_waits_for_the_desktops_answer` in the new `crates/pi-remote-core/tests/thread_model.rs`. See them fail.
- [ ] 3.2 Implement Decision 4 in `view.rs`, `effects.rs`, `app.rs`, `connection.rs` and `demo.rs`, and the demo part of Decision 6 in `header.rs` and `demo.rs`. Regenerate the core's Swift types the way `crates/pi-remote-core/tests/typegen.rs` says. Run both `Verified by` commands and `cargo test -p pi-remote-core`.

## 4. iOS (Decisions 5 and 6)

- [ ] 4.1 Write `testComposerPicksModelAndThinking` and `testProjectHeaderButtonsFireAlone` in the new `apps/ios/PiUITests/DemoTests+ThreadModel.swift` from `specs/ios-app/spec.md`. Run `testProjectHeaderButtonsFireAlone` before the Swift fix and see it fail at the "does not show within 3 seconds" step.
- [ ] 4.2 Implement Decision 5 in `ComposerBar.swift` and the Swift part of Decision 6 in `ThreadRowView.swift`. Run both `Verified by` commands of `specs/ios-app/spec.md`, and `--only PiUITests/DemoTests/testNewThreadAttachmentsModelAndThinking`, `--only PiUITests/DemoTests/testThreadListMirrorsTheSidebar` and `--only PiUITests/DemoTests/testNewThreadSheetAndProjectIcons`, because the demo header now has the Run and More buttons.
- [ ] 4.3 Run `node apps/ios/scripts/ios.mjs lint`.

## 5. Finish

- [ ] 5.1 Run every `Verified by` command of this change once more. Review the diff for leftovers and duplicate paths. Push.
