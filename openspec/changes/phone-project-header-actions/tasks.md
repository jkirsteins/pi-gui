## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Check that `crates/pi-remote-protocol/src/lib.rs` still has `SUPPORTED_VERSIONS` with `max: 4`. If it has a higher max, stop and tell the lead: this change takes the next version after the base branch's highest, and the numbers in the specs change.
- [x] 0.2 Read `design.md` first. It has the names, fields, texts and file paths. Use them as written.
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.4 Testing rule (user decision for the epic): run only focused checks: the `Verified by` commands, cargo tests and desktop unit tests, and `node apps/ios/scripts/ios.mjs build`. No Electron e2e, no iOS simulator UI tests, no live relay, no screenshots.

## 1. Protocol (Decision 1)

- [x] 1.1 Create `crates/pi-remote-protocol/tests/project_actions.rs` with `project_action_messages_have_the_documented_json_and_older_json_is_unchanged`, using the JSON strings of design.md, decision 1. Update `overlapping_ranges_agree_on_the_highest_common_version` in `tests/versions.rs` to its scenario. See both fail.
- [x] 1.2 Implement decision 1 in `src/envelope.rs` and `src/lib.rs`. Add the new `Project` fields and `CommandResult.run` to every literal in the workspace (`cargo build --workspace --tests` lists them, for example `crates/pi-remote-core/src/demo.rs` and `crates/pi-remote-core/tests/common/mod.rs`). Regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Update `README.md`. Change case (c) of `ending_answers_stop_retrying` in `crates/pi-remote-core/tests/pairing.rs` to a desktop of versions 6 to 6 and a phone range of 1 to 5. Run both `Verified by` commands of `specs/remote-protocol/spec.md`, `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope`, `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model` and `cargo test -p pi-remote-core --test pairing`.

## 2. Desktop projection and header actions (Decisions 2 and 3)

- [x] 2.1 Add `projects say which header actions the sidebar offers` to `apps/desktop/tests/unit/phone-projection.spec.ts`. See it fail. Add `linkedWorktreeOf` to `apps/desktop/contracts/workspace-roots.ts` and the two offers to `projectThreads`. Run its `Verified by` command and the whole `phone-projection.spec.ts`.
- [x] 2.2 Create `apps/desktop/tests/unit/phone-projects.spec.ts` with `phone header actions run the sidebar's actions, and invalid ones change nothing` and `script lists, starts and stops take the run menu's paths`. Use a fake `PhoneProjectHost` that records every call; its `runAction` sets a flag, runs the action inside the real `withActionErrorScope`, and clears the flag. See both fail.
- [x] 2.3 Add `expectPhoneProjectCommand` to `apps/desktop/electron/ipc/request-validation.ts`, extend `commandResult` in `phone-commands.ts` and update its callers, and create `apps/desktop/electron/remote/phone-projects.ts`. Route `project_command` and `scripts_request` in `PhoneView.receive`. Run both `Verified by` commands, `phone-commands.spec.ts`, `phone-start.spec.ts` and `phone-view.spec.ts`.
- [x] 2.4 Add `launchScriptRun` and `startScriptRunFromPhone` to `apps/desktop/electron/application/app-store.ts` and wire `projects` in `apps/desktop/electron/main.ts` as decision 3 says. Run `pnpm --dir apps/desktop exec tsc -p tsconfig.electron.json --noEmit` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/script-run-owner.spec.ts`.

## 3. Desktop run watching (Decision 4)

- [x] 3.1 Create `apps/desktop/tests/unit/phone-run-watch.spec.ts` with `a watched run's output reaches the phone once, paced and within the limit`. Use `fakeClock` from `phone-fake-host.ts` and a fake `PhoneRunHost` whose `runOutput` returns a promise the test resolves. See it fail.
- [x] 3.2 Create `apps/desktop/electron/remote/phone-run-watch.ts`, make `PhoneView` own one `PhoneRunWatch` (route `watch_run`, dispose it in `dispose`), and wire `runs` in `main.ts`. Run the `Verified by` command, `phone-view.spec.ts`, both TypeScript checks (`pnpm --dir apps/desktop exec tsc -p tsconfig.json --noEmit` and the electron one), and `node --test scripts/remote-protocol-types.test.mjs`.

## 4. Core: preferences, folding and "+" (Decisions 5 and 6)

- [x] 4.1 Give the test shell in `crates/pi-remote-core/tests/common/mod.rs` the `prefs` field, the `log.prefs` list and the `Prefs` answers of decision 5. Create `crates/pi-remote-core/tests/project_header.rs` with `folding_stays_on_the_phone_and_survives_a_restart` and `plus_chooses_its_project_for_the_new_thread_sheet`. See them fail.
- [x] 4.2 Add the `Prefs` effect, `ToggleProject`, `OpenNewThread`, the `ProjectView` fields `folded` and `active`, and `NewThreadView.project`. Run both `Verified by` commands and `cargo test -p pi-remote-core`.

## 5. Core: header menu (Decision 7)

- [x] 5.1 Add `header_actions_send_one_command_per_project_and_show_the_answer` and `removes_ask_first_and_header_actions_need_an_online_version_5_desktop` to `crates/pi-remote-core/tests/project_header.rs`. For the version 4 core, give the `FakeDesktop` the versions 1 to 4. See them fail.
- [x] 5.2 Implement decision 7 in `view.rs`, `effects.rs`, `app.rs` and `connection.rs`. Run both `Verified by` commands and `cargo test -p pi-remote-core`.

## 6. Core: Run menu and run view (Decisions 8 and 9)

- [x] 6.1 Create `crates/pi-remote-core/tests/runs.rs` with `the_run_menu_lists_scripts_starts_one_and_opens_its_run` and `the_run_view_shows_clean_live_output_stops_the_run_and_follows_it_after_a_reconnect`. See them fail.
- [x] 6.2 Create `crates/pi-remote-core/src/runs.rs` and implement decisions 8 and 9 in it and in `view.rs`, `effects.rs`, `app.rs` and `connection.rs`. Run both `Verified by` commands, `cargo test -p pi-remote-core`, `node scripts/check-remote-core-portable.mjs` and `pnpm check:rust`.
- [x] 6.3 Run `node scripts/check-cargo-test.mjs pi-remote-core typegen shell_types_generate_swift`, and add any new internal event name (`prefsLoaded`, `prefsDone`) to its list of internal events that must not reach Swift.

## 7. iOS (Decision 10)

- [x] 7.1 Implement decision 10 in `apps/ios/Pi`: `Shell/CoreShell.swift`, `Views/ThreadRowView.swift`, `Views/ThreadListView.swift`, `Views/NewThreadSheet.swift`, and the new `Views/RunMenuSheet.swift` and `Views/RunOutputSheet.swift`. Handle `.prefs` as its own case in `CoreShell.perform`; add no `default` case. Run the `Verified by` command of `specs/ios-app/spec.md` and `node apps/ios/scripts/ios.mjs guardrails`.

## 8. Close

- [x] 8.1 Review the diff for unused code, duplicate paths and copies of generated protocol types. Run every `Verified by` command of the four delta specs once more, then `cargo test --workspace`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-*.spec.ts`, and both TypeScript checks.
