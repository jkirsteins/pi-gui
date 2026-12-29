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

## Review fix round 1

The designer edited the contract for findings 1, 2 and 4: `specs/ios-app/spec.md` (requirement and scenario, new check), `specs/desktop-remote-api/spec.md` (the run watcher requirement and scenario), `specs/remote-client-core/spec.md` (the header menu requirement, and the Run menu and run view scenarios), and `design.md` (decisions 4 and 7 and spike S11). Commit these edits with the fixes below. Scenario names stay the same except the iOS one; every `Verified by` test name stays the same.

- [x] R1.1 (finding 1, accepted, rule 2: reachable trigger, broken App Store Connect rule, the TestFlight upload is refused) Declare the `UserDefaults` use in the privacy manifest.
  - Create `apps/ios/scripts/check-privacy-manifest.mjs`. It runs `plutil -convert json -o - <manifest>` with the manifest at `path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "Pi", "PrivacyInfo.xcprivacy")` and parses the JSON. It exits 1 with a message naming what is missing unless `NSPrivacyAccessedAPITypes` has an entry whose `NSPrivacyAccessedAPIType` is `NSPrivacyAccessedAPICategoryUserDefaults` and whose `NSPrivacyAccessedAPITypeReasons` includes `CA92.1`, and an entry for `NSPrivacyAccessedAPICategoryFileTimestamp` with `C617.1`. On success it prints `ok: the privacy manifest declares UserDefaults (CA92.1) and file timestamps (C617.1)`.
  - Run it before the next step and see it exit 1 (the designer checked the same rule against today's manifest: exit 1).
  - In `apps/ios/Pi/PrivacyInfo.xcprivacy`, add a second dict to `NSPrivacyAccessedAPITypes` after the file timestamp one: `NSPrivacyAccessedAPIType` = `NSPrivacyAccessedAPICategoryUserDefaults`, `NSPrivacyAccessedAPITypeReasons` = `["CA92.1"]`. Keep tabs as in the file.
  - In `apps/ios/README.md`, change the privacy manifest row to name both reasons: `C617.1` file timestamps and `CA92.1` app-only UserDefaults preferences.
  - Run the `Verified by` command of `specs/ios-app/spec.md` and `node apps/ios/scripts/ios.mjs guardrails`.

- [x] R1.2 (finding 2, accepted, rule 1: the reviewer's test shows two `run_output` frames 100 ms apart after a watch change, against "each `run_output` SHALL wait until 250 ms after the last one") Pace across watches in `apps/desktop/electron/remote/phone-run-watch.ts`.
  - Update `a watched run's output reaches the phone once, paced and within the limit` in `apps/desktop/tests/unit/phone-run-watch.spec.ts` to the scenario as now written: the state also has the running run "run-c" of "serve"; the new step at 1150 ms (watch "run-c", read resolves at once with "c\n" and end 2) expects nothing from 1150 to 1349 ms and one `run_output` for "run-c" with "c\n" and `replace` true at 1350 ms; the watch of no run moves to 1400 ms and the chunk (for "run-c") to 1500 ms. Run it and see it fail: the "run-c" message goes at 1150 ms.
  - Remove `lastSentAt` from `Watching`. Add `private lastSentAt: number | undefined` to `PhoneRunWatch`; `transmit` sets it, `schedule` reads it, and nothing resets it (not `watch`, not `end`).
  - Add `replaceNext: boolean` to `Watching`, false at creation.
  - Rewrite `firstOutput`: after the record check, set `watching.held = undefined`, `watching.pending = snapshot.text`, `watching.replaceNext = true`, `watching.sent = snapshot.end`; call `this.schedule(watching)`; then run each held chunk through `this.take(watching, chunk)`. This order sends the snapshot alone when it is due at once (the 10 ms and 260 ms steps stay as they are), and joins held chunks into the replace message when it must wait.
  - In `flush`: when `watching.replaceNext` is true, set it to false and send `replace` true with `fittingEnd(header, text)`. Otherwise keep the current fit-or-replace logic.
  - Run the `Verified by` command, `apps/desktop/tests/unit/phone-view.spec.ts`, and `pnpm --dir apps/desktop exec tsc -p tsconfig.electron.json --noEmit`.

- [x] R1.3 (finding 4, accepted, rule 2: start a script in P1, close its menu and open P3's before the refusal; `show_origin_error` writes to whichever menu or run view is open, so P3's menu shows P1's error, breaking "a refusal SHALL show where the action was taken") Show each answer only where it belongs, in `crates/pi-remote-core/src/header.rs`.
  - Update `the_run_menu_lists_scripts_starts_one_and_opens_its_run` and `the_run_view_shows_clean_live_output_stops_the_run_and_follows_it_after_a_reconnect` in `crates/pi-remote-core/tests/runs.rs` to the scenarios as now written: the snapshot adds P3 (offers Run, one thread); the Run menu test ends with the two new steps (refusal, then connection loss, each while P3's menu is open: P3's menu has no error, P1's `ProjectView.error` has the text); the run view test gets the "run-c" step and the Show of "run-a" again after the first "Unknown run". See both fail.
  - Add `pub run: Option<String>` to `PendingProjectCommand`. `send_project_command` sets it to `Some(run)` for `ProjectAction::StopRun { run }` and to `None` otherwise.
  - Replace `show_origin_error(project, origin, error)` with `fn show_answer_error(&mut self, pending: &PendingProjectCommand, error: String)`:
    - `Origin::RunMenu`: when `self.run_menu` is some and its `project == pending.project`, set its `error`;
    - `Origin::RunView`: when `self.run` is some and `pending.run.as_deref() == Some(open.id.as_str())`, set its `error`;
    - otherwise, and for `Origin::Header`, insert the error into `self.header.errors` for `pending.project`.
  - Give `clear_origin_error` the same matching: it takes `(project, origin, run: Option<&str>)` and clears the Run menu's or run view's error only when that menu is the project's or that run view is the run; for `Header` it removes the header error as today. `send_project_command` passes the stop's run.
  - Use `show_answer_error` in both `on_project_result` and `end_project_commands`. Leave the `starts_run` success path as it is.
  - Run both `Verified by` commands, `cargo test -p pi-remote-core` and `pnpm check:rust`.

- Refuted, finding 3 (`header.rs:63`, header actions stay enabled between a base mismatch and the resync snapshot). It meets no blocking rule. Rule 2 needs a broken invariant and a material consequence, and neither holds:
  - The contract's "fresh" is the existing stale rule of remote-client-core ("While the desktop is unreachable the last view stays visible, stale and read-only": stale means not online with a snapshot of the current session). `can_header` uses `!self.stale()`, as the composer does (`thread_allows` in `app.rs`), so the code matches the contract.
  - Every header action is checked by the desktop against its current state (`handlePhoneProjectCommand`: "Unknown project", "This project has no worktree to remove", "Unknown run"), and project ids do not change. So an action from a list one push old does what the user chose, or is refused with an error. The list is always at least one push old anyway.
  - A gap only makes the resync window one round trip long. Making a gap stale is a change to the shared stale rule for all of the phone, not part of this change; a backlog task can propose it.

## Review fix round 2

No contract change: the iOS scenario's text and its `Verified by` command stay as they are. The fix makes the check match what the scenario already says ("lists ... the reason `CA92.1`").

- [x] R2.1 (finding: `apps/ios/scripts/check-privacy-manifest.mjs:26` accepts a scalar reason; accepted, rule 3: the review bar covers the manifest's `UserDefaults` declaration, and the designer reproduced the miss: with `NSPrivacyAccessedAPITypeReasons` set to the string `"CA92.1"` by `plutil -replace ... -string CA92.1` on a copy, the check exits 0, because `String.prototype.includes` matches substrings. Apple's format needs an array of reason strings, and the same bug also accepts a string such as `"CA92.10"`) Make the check require arrays.
  - Change `check-privacy-manifest.mjs`:
    - The manifest path is `process.argv[2]` when given, else the current default path.
    - `NSPrivacyAccessedAPITypes` must be an array; anything else counts as declaring nothing.
    - An entry matches only when `Array.isArray(entry.NSPrivacyAccessedAPITypeReasons)` is true and the array has an element equal (`===`) to the reason. Replace the `?? []` and `.includes` on line 26 with this test.
    - The messages and exit codes stay as they are.
  - Create `apps/ios/scripts/check-privacy-manifest.test.mjs` with `node:test`. It writes manifests into a temp folder from `fs.mkdtempSync(path.join(os.tmpdir(), "privacy-"))` by copying `apps/ios/Pi/PrivacyInfo.xcprivacy` and editing the copy with `plutil`. It runs the script on each with `spawnSync(process.execPath, [script, file])`, and asserts:
    - the checked-in manifest: exit 0;
    - the `UserDefaults` reasons replaced by the string `CA92.1` (`plutil -replace NSPrivacyAccessedAPITypes.1.NSPrivacyAccessedAPITypeReasons -string CA92.1`): exit 1;
    - those reasons replaced by the array `["CA92.10"]` (`-json '["CA92.10"]'`): exit 1;
    - the `UserDefaults` entry removed (`plutil -remove NSPrivacyAccessedAPITypes.1`): exit 1;
    - `NSPrivacyAccessedAPITypes` replaced by the string `x`: exit 1.
      Name the test `the privacy manifest check needs each reason in an array`. Before the script change, the first two mutation cases exit 0, so the test fails. The index `1` is the `UserDefaults` entry's position in the checked-in file (after the file timestamp entry).
  - Run `node --test apps/ios/scripts/check-privacy-manifest.test.mjs`, then the `Verified by` command of `specs/ios-app/spec.md`.
