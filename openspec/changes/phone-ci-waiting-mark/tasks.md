## 0. Rework of commit 0daf399d2

Commit 0daf399d2 added `CiWaiting` and `ThreadSummary.ci_waiting`. The revised contract replaces them with `quiet_mark`. Reuse that commit's places and test layout:

- [ ] 0.1 In `crates/pi-remote-protocol/src/envelope.rs`, remove the `CiWaiting` enum and the `ci_waiting` field. In `lib.rs`, replace the `CiWaiting` export with `QuietKind` and `QuietMark` (task 1.2 adds them).
- [ ] 0.2 Replace every `ci_waiting: None` that the commit added (`crates/pi-remote-core/src/demo.rs`, `crates/pi-remote-core/tests/common/mod.rs`, `crates/pi-remote-protocol/tests/generated.rs`, `tests/summary.rs`) with `quiet_mark: None`.
- [ ] 0.3 In `crates/pi-remote-protocol/tests/summary.rs`, rename the test `thread_summary_ci_waiting_round_trips_and_old_readers_ignore_it` to `quiet_marks_round_trip_and_old_readers_ignore_them`, and rewrite its body as task 1.1 says. Keep its old-reader struct pattern.

## 1. Protocol field

- [ ] 1.1 Write `quiet_marks_round_trip_and_old_readers_ignore_them` in `crates/pi-remote-protocol/tests/summary.rs`, as the scenario in `specs/remote-protocol/spec.md` says. For the old reader, define in the test `#[derive(serde::Deserialize)]` structs `OldPill { id, label, status: ThreadStatus, needs_you: bool }`, `OldSummary { id, project_id, title, status: ThreadStatus, needs_you: bool, #[serde(default)] task_threads: Vec<OldPill> }` and `OldSnapshot { seq: u32, projects: Vec<serde_json::Value>, threads: Vec<OldSummary> }`. Run it and see it fail to compile.
- [ ] 1.2 In `envelope.rs`, add the typeshare enum `QuietKind { Ci, Sleeping }` (`Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq`, `#[serde(rename_all = "snake_case")]`) and the typeshare struct `QuietMark { kind: QuietKind, rolled_up: bool, wakes_at: Option<String> }` (`Serialize, Deserialize, Debug, Clone, PartialEq, Eq`), with the serde attributes of design.md "Wire shape" and one doc line per item. Add `pub quiet_mark: Option<QuietMark>` after `rolled_up_running` in both `ThreadSummary` and `TaskThread`, with `#[serde(default, skip_serializing_if = "Option::is_none")]`. Do not change `SUPPORTED_VERSIONS`.
- [ ] 1.3 Add `quiet_mark: None` to every `ThreadSummary` and `TaskThread` literal the compiler names (protocol tests, `demo.rs`, `task_thread` in `demo.rs`, `tests/common/mod.rs`, `tests/task_threads.rs`, other core tests). Regenerate the TypeScript and Swift types with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.
- [ ] 1.4 Run the scenario's `Verified by` command, then `cargo test -p pi-remote-protocol`. Commit with this change folder and push to the open draft PR #248.

## 2. Desktop rule and titles

- [ ] 2.1 Write the tests "quiet mark priority" and "quiet mark titles say when the thread wakes" in `apps/desktop/tests/unit/thread-groups.spec.ts`, as the scenarios in `specs/sidebar-child-activity/spec.md` say. Build the task worktree, child links (`role: "babysitter"` / `"implementer"`) and scheduled tasks as plain state, like the projection spec's `workspace`, `session` and `link` helpers. For the previous-model step, call `buildThreadSidebarModel(next, now, first)`. Run them and see them fail.
- [ ] 2.2 In `apps/desktop/contracts/thread-groups.ts`: add `wakeAt?: string` and `taskCiPending?: true` to `ThreadListEntry` with one doc line each; compute them in `buildThreadSidebarModel` as design.md "The facts" says; compare both in `sameEntry`; add "sleeping" to `ThreadIndicator`; change `threadIndicator` to the order in design.md "The rule" (update its doc comment); add `export interface QuietMark` and `export function quietMark(thread)`; rewrite `ciSource` on top of `quietMark`.
- [ ] 2.3 Add `apps/desktop/contracts/quiet-mark-title.ts` with `quietMarkTitle`, as design.md "Titles and time format" says.
- [ ] 2.4 Run both scenario commands, then `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts`. Commit and push.

## 3. Desktop look

- [ ] 3.1 Write the test "a babysitter shows the CI ring and the moon" in `apps/desktop/tests/core/task-pills.spec.ts`, as the third scenario in `specs/sidebar-child-activity/spec.md` says. Use `startRig`, `startTaskThread` and `child(rig, lead, "Role: babysitter | Effort: low | Task: Ship it")`. Create and pause the task with `window.evaluate` on `globalThis.window.piApp`, as `tests/core/scheduled-tasks.spec.ts` does. Rename with `piApp.renameSession({ workspaceId, sessionId }, "[CI] Ship it")`. Find the lead row with `.session-row[data-session-id="<lead id>"]` or the selector the file already uses. Run it and see it fail.
- [ ] 3.2 Add `MoonIcon` to `apps/desktop/src/ui/icons.tsx`. In `apps/desktop/src/features/threads/sidebar.tsx`, draw the "sleeping" mark and take both quiet titles from `quietMarkTitle(quietMark(thread)!)`, as design.md "Desktop look" says. Add the CSS to `apps/desktop/src/styles/sidebar.css`.
- [ ] 3.3 In `apps/desktop/src/app/use-task-threads.ts`, build `taskQuietMarks` next to `taskIndicators`, pass it through `composer-panel.tsx` to `TaskPills` as the prop `quiet: ReadonlyMap<string, QuietMark>`, and draw the pill marks and titles as design.md says. Add `.task-pill__status--ci` and `.task-pill__status--sleeping` to `apps/desktop/src/styles/main.css`.
- [ ] 3.4 Run the scenario's `Verified by` command. Then run `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a lead waiting on CI shows the CI mark"` and `pnpm --filter @pi-gui/desktop run test:core:sidebar-ci-mark`. Commit and push.

## 4. Desktop projection

- [ ] 4.1 Write the tests "only rows that show a quiet mark carry quiet_mark" and "a lead row and its pills carry the babysitter's marks" in `apps/desktop/tests/unit/phone-projection.spec.ts`, as the scenarios in `specs/desktop-remote-api/spec.md` say. Give Q an open question with `sessionExtensionUiBySession: { "main:Q": dialogs(select("q")) }`. Check absent keys with `expect(x).not.toHaveProperty("quiet_mark")`. Run them and see them fail.
- [ ] 4.2 In `apps/desktop/electron/remote/phone-projection.ts`, add a local `function wireQuietMark(mark: QuietMark | undefined): Pick<ThreadSummary, "quiet_mark">` that returns `{}` for undefined and otherwise `{ quiet_mark: { kind: QuietKind.Ci | QuietKind.Sleeping, ...(source rolled-up ? { rolled_up: true } : {}), ...(wakeAt ? { wakes_at: wakeAt } : {}) } }`. Spread it in the `projectThreads` summary (`quietMark(entry)`), in `ownPill` (`quietMark({ ...entry, children: undefined })` when the entry exists), and in the workflow subtask-lead pills (`quietMark(child)`).
- [ ] 4.3 Run both scenario commands, then `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts`. Commit and push.

## 5. Core indicators

- [ ] 5.1 Write `quiet_mark_rows_get_their_mark_and_higher_marks_win` in `crates/pi-remote-core/tests/mirror.rs` (use `full_thread`, `paired_online`, `snapshot`, `row` like `thread_rows_carry_the_sidebar_mark_and_stage_badge`) and `pills_get_the_quiet_mark_and_higher_marks_win` in `crates/pi-remote-core/tests/task_threads.rs` (use `online` and `marks`, and read `wakes_at` from the pills), as the scenarios in `specs/remote-client-core/spec.md` say. Run them and see them fail.
- [ ] 5.2 In `crates/pi-remote-core/src/view.rs`, add the four `ThreadIndicatorView` variants after `RunningRolledUp`, each with one doc line, and `wakes_at: Option<String>` to `ThreadRow` and `PillView` with a doc line.
- [ ] 5.3 In `crates/pi-remote-core/src/mirror.rs`, add `quiet_indicator` and use it in `indicator()` and `pill_indicator()`, as design.md "Core" says. Fill `wakes_at` where `ThreadRow` and `PillView` are built. Do not change `header.rs`.
- [ ] 5.4 Run both scenario commands, then `cargo test -p pi-remote-core --test mirror --test task_threads`, then `node scripts/check-cargo-test.mjs pi-remote-core typegen shell_types_generate_swift`, then `pnpm check:rust`. Commit and push.

## 6. iOS marks and demo

- [ ] 6.1 In `crates/pi-remote-core/src/demo.rs`, add the rows of design.md "Demo rows" after "demo-18", with a `const DEMO_WAKE`. Run `cargo test -p pi-remote-core --test demo`.
- [ ] 6.2 Write `PiUITests/QuietMarkTextTests.swift` with `testLabelsSayWhenTheThreadWakes`, and `PiUITests/DemoTests+QuietMarks.swift` (`extension DemoTests`) with `testQuietMarksShowOnRowsAndPills`, as the scenarios in `specs/ios-app/spec.md` say. In the demo test, swipe up at most 3 times until each row's title is hittable, like `testLeadThatRunsAWorkflowShowsBothListsInOneRow`, and check sizes with `XCTAssertEqual(mark.frame.width, 11, accuracy: 0.5)` and the same for height.
- [ ] 6.3 Add `apps/ios/Pi/Views/QuietMarkText.swift` as design.md says, and add it to the `PiUITests` sources in `apps/ios/project.yml`.
- [ ] 6.4 In `apps/ios/Pi/Views/ThreadRowView.swift`, add `CiWaitingRing` and `SleepingMoon` and the four `mark` cases, as design.md "iOS look" says. In `apps/ios/Pi/Views/TaskPillRow.swift`, add the four cases to `value` and `mark`.
- [ ] 6.5 Run both scenario commands. Then run, one at a time, `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkerPillsShowTheirModelMark` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testThreadRowsArchiveBySwipeAndLongPress`. Never run the whole PiUITests or DesktopE2ETests suite. Then run `node apps/ios/scripts/ios.mjs lint`. Commit and push.

## 7. Close

- [ ] 7.1 Run every `Verified by` command of this change once more. Review the diff for leftovers and simplify. Push.

## 8. After the merge: rebuild and restart the desktop

Run these only after the pull request is merged into `jk` and the primary checkout `/Users/janis.kirsteins/Projects/pi-gui` is on `jk` and pulled. They are a deployment step, not a scenario. Run them when no other pi-gui thread is running, or the quit waits for the user (see design.md "Deployment").

- [ ] 8.1 In the primary checkout, build to a side folder. `package:dir` writes into the running app's folder, so run its two steps with one more flag: `cd apps/desktop && pnpm run build && pnpm exec electron-builder --mac --dir --publish never -c.mac.extendInfo.PiGuiCommit=$(git rev-parse HEAD) -c.directories.output=release/next`. Check that `plutil -extract PiGuiCommit raw -o - release/next/mac-arm64/pi-gui.app/Contents/Info.plist` prints the merge commit (`git rev-parse HEAD`).
- [ ] 8.2 Write `/tmp/pi-gui-relaunch.sh`. It does, in order, and appends each step with a time to `/tmp/pi-gui-relaunch.log`:
  1. Sleep 30 seconds, so the run that started it can end.
  2. Find the pid of `/Users/janis.kirsteins/Projects/pi-gui/apps/desktop/release/mac-arm64/pi-gui.app/Contents/MacOS/pi-gui` with `pgrep -fx`. Send it `kill -TERM`.
  3. Poll every 5 seconds, for at most 10 minutes, until that pid is gone. If it is still there, log "quit blocked, likely the running-threads prompt; nothing changed" and exit 1. Never send SIGKILL.
  4. In `apps/desktop/release/mac-arm64`: if `pi-gui.app.previous` exists, rename it to `pi-gui.app.previous-<UTC yyyymmddHHMMSS>`. Rename `pi-gui.app` to `pi-gui.app.previous`. Rename `apps/desktop/release/next/mac-arm64/pi-gui.app` to `apps/desktop/release/mac-arm64/pi-gui.app`. Delete nothing.
  5. Run `open /Users/janis.kirsteins/Projects/pi-gui/apps/desktop/release/mac-arm64/pi-gui.app`.
  6. Sleep 20 seconds. Run `node apps/desktop/scripts/check-running-build.mjs` in the primary checkout and append its output and exit code to the log.
- [ ] 8.3 Before you start the script, make a one-shot scheduled task (`create_scheduled_task`, `repeat: once`, `at` 5 minutes from now, `session_id: "current"`) with the instruction: "Read /tmp/pi-gui-relaunch.log. Run node apps/desktop/scripts/check-running-build.mjs in /Users/janis.kirsteins/Projects/pi-gui. Report whether pi-gui runs the merge commit." The relaunch ends this run, and the task brings this thread back after the restart.
- [ ] 8.4 Start the script detached, so the quit does not end it: `/usr/bin/perl -MPOSIX=setsid -e 'fork and exit 0; setsid(); open STDIN,"</dev/null"; open STDOUT,">>/tmp/pi-gui-relaunch.log"; open STDERR,">&STDOUT"; exec @ARGV' /bin/sh /tmp/pi-gui-relaunch.sh`. Then end the run.
- [ ] 8.5 When the scheduled task runs, confirm: the log shows every step, `check-running-build.mjs` prints `ok: ... runs commit <merge commit> with the phone addon`, and `pgrep -fx` finds the pi-gui process. If the quit was blocked, tell the user that a running thread held the quit prompt, and that the new build waits in `apps/desktop/release/next`.
- [ ] 8.6 The phone: Xcode Cloud builds every push to `jk` for TestFlight. Run `node apps/ios/scripts/ios.mjs testflight-status` in the primary checkout. Tell the user whether the build from the merge commit is ready for internal testers, so they can update the app in TestFlight.
