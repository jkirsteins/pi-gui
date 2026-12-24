## 0. Base

- [ ] 0.1 Merge `origin/jk` into the branch (no rebase). Read `max` of `SUPPORTED_VERSIONS` in `crates/pi-remote-protocol/src/lib.rs`. It should be 10. If it is 11 or more, use the next free number for every "11" of this change (specs, design, tests) and tell the lead.

## 1. Protocol: version 11 and the New project messages (design decision 1)

- [ ] 1.1 Write `crates/pi-remote-protocol/tests/new_project.rs` with `new_project_messages_have_the_documented_json`, using the four JSON strings of decision 1. Run it and see it fail to compile.
- [ ] 1.2 In `crates/pi-remote-protocol/tests/versions.rs`, `overlapping_ranges_agree_on_the_highest_common_version`: expect `SUPPORTED_VERSIONS` 1 to 11, the second pair at version 11, and `NEW_PROJECT_SINCE_VERSION` 11.
- [ ] 1.3 Add `BaseFolder`, the three `Message` variants and `NEW_PROJECT_SINCE_VERSION` with `SUPPORTED_VERSIONS` max 11, with the doc comments of decision 1. Export `BaseFolder` and the constant. Regenerate the TypeScript and Swift types. Update `README.md`.
- [ ] 1.4 Move the version numbers in `crates/pi-remote-core/tests/pairing.rs` (`ending_answers_stop_retrying`) and `crates/pi-remote-core/tests/screen.rs` up by one.
- [ ] 1.5 Run `node scripts/check-cargo-test.mjs pi-remote-protocol new_project new_project_messages_have_the_documented_json`, `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version` and `cargo test -p pi-remote-protocol --test readme --test generated --test versions`. All pass. Commit with this change's `openspec/changes/phone-new-project/` and push. Open a draft pull request with `--base jk`.

## 2. Desktop: suggested folders and the create command (design decisions 2 and 3)

- [ ] 2.1 Write `apps/desktop/tests/unit/phone-new-project.spec.ts` with the four tests of the desktop-remote-api scenarios, as decision 2 and 3 describe. Run them and see them fail.
- [ ] 2.2 Add `newProjectOptionsMessage` and its `PhoneView` case (decision 2).
- [ ] 2.3 Add `expectPhoneCreateProject` (`request-validation.ts`), `PhoneCreateHost` and `handlePhoneCreateProject` (`phone-start.ts`), `PhoneViewHost.create` and the `create_project` case (`phone-view.ts`), `createPhoneCreateHost`, `AppStore.phoneCreateHost`, and the `main.ts` wiring (decision 3). Add a `create` stub to the existing unit test hosts.
- [ ] 2.4 Run the four scenario commands, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts apps/desktop/tests/unit/phone-view.spec.ts apps/desktop/tests/unit/ipc-request-validation.spec.ts apps/desktop/tests/unit/new-project-defaults.spec.ts`, and `pnpm --dir apps/desktop run typecheck`. All pass. Commit and push.

## 3. Core: the New project part (design decision 4)

- [ ] 3.1 Write `crates/pi-remote-core/tests/new_project.rs` with `the_new_project_part_shows_the_desktops_folders_with_the_default_first`, `a_create_sends_the_form_and_opens_the_new_thread`, `a_refused_create_shows_the_error_and_opens_nothing` and `a_pending_create_is_sent_again_and_given_up_on_an_older_desktop`, following the scenario texts. Run them and see them fail.
- [ ] 3.2 Add the model fields, the events, `NewProjectView` and `BaseFolderView`, `can_create_project`, the hint, the `OpenNewProject` and `CreateProject` handling, `NewProjectOptions` handling, the id fill-in in `on_start_id`, `fail_start`, and the reconnect rule in `connection.rs`, as decision 4 says.
- [ ] 3.3 Run the four scenario commands, `cargo test -p pi-remote-core --test new_thread --test pairing --test screen --test reconnect` and `pnpm check:rust`. All pass. Commit and push.

## 4. iOS: the row and the form (design decision 5)

- [ ] 4.1 Write `apps/ios/scripts/new-project-sheet.test.mjs` as decision 5 says. Run it and see it fail.
- [ ] 4.2 Add `Theme.Icon.newProject`, the row and the mode in `NewThreadSheet.swift`, and `NewProjectForm.swift`, as decision 5 says.
- [ ] 4.3 Run `node apps/ios/scripts/ios.mjs build && node --test --test-name-pattern "new project sheet" apps/ios/scripts/new-project-sheet.test.mjs`, `node apps/ios/scripts/ios.mjs guardrails` and `pnpm check:ios`. All pass. Commit and push.

## 5. Close

- [ ] 5.1 Run every `Verified by` command of this change once more. All pass. Push.
