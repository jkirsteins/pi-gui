## 1. Protocol field

- [ ] 1.1 Write the test `thread_summary_ci_waiting_round_trips_and_old_readers_ignore_it` in `crates/pi-remote-protocol/tests/summary.rs`, as the scenario in `specs/remote-protocol/spec.md` says. For the old reader, define in the test a `#[derive(serde::Deserialize)] struct OldSummary` with `id`, `project_id`, `title`, `status: ThreadStatus` and `needs_you: bool`, and a `struct OldSnapshot { seq: u32, projects: Vec<serde_json::Value>, threads: Vec<OldSummary> }`. Read the message body `{"seq":1,"projects":[],"threads":[{...,"ci_waiting":"rolled_up"}]}` into `OldSnapshot`. Run it and see it fail to compile.
- [ ] 1.2 In `crates/pi-remote-protocol/src/envelope.rs`, add the typeshare enum `CiWaiting { Own, RolledUp }` (`Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq`, `#[serde(rename_all = "snake_case")]`, one doc line per value). Add `pub ci_waiting: Option<CiWaiting>` to `ThreadSummary` after `rolled_up_running`, with `#[serde(default, skip_serializing_if = "Option::is_none")]` and a doc line. Do not change `SUPPORTED_VERSIONS`.
- [ ] 1.3 Add `ci_waiting: None` to every `ThreadSummary` literal the compiler names (protocol tests, `crates/pi-remote-core/src/demo.rs`, `crates/pi-remote-core/tests/common/mod.rs`, other core tests). Regenerate the TypeScript and Swift types with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.
- [ ] 1.4 Run the scenario's `Verified by` command, then `cargo test -p pi-remote-protocol`. Commit with this change folder and push. Open a draft pull request with `--base jk`.

## 2. Desktop projection

- [ ] 2.1 Write the test "only rows that show the CI mark carry ci_waiting" in `apps/desktop/tests/unit/phone-projection.spec.ts`, as the scenario in `specs/desktop-remote-api/spec.md` says. Build the workflow with the file's `flowFixture` and `flowNode` helpers or the same shape. Give Q an open question with `sessionExtensionUiBySession: { "main:Q": dialogs(select("q")) }`. Check that the key is absent with `expect(summary).not.toHaveProperty("ci_waiting")`. Run it and see it fail.
- [ ] 2.2 In `apps/desktop/electron/remote/phone-projection.ts`, import `ciSource` from `../../contracts/thread-groups` and `CiWaiting` from the generated protocol types. In the summary literal of `projectThreads`, after the `rolled_up_running` line, add the field: `own` gives `CiWaiting.Own`, `rolled-up` gives `CiWaiting.RolledUp`, nothing gives no key. Do not touch `ownPill`, the workflow pills or the thread-start rows.
- [ ] 2.3 Run the scenario's `Verified by` command, then `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts`. Commit and push.

## 3. Core indicator

- [ ] 3.1 Write the test `ci_waiting_rows_get_the_ci_mark_and_higher_marks_win` in `crates/pi-remote-core/tests/mirror.rs`, as the scenario in `specs/remote-client-core/spec.md` says. Use `full_thread`, `paired_online`, `snapshot` and `row` like `thread_rows_carry_the_sidebar_mark_and_stage_badge`. Run it and see it fail.
- [ ] 3.2 In `crates/pi-remote-core/src/view.rs`, add to `ThreadIndicatorView`, after `RunningRolledUp`: `CiWaiting` ("The thread waits on CI checks. Drawn as the dashed ring.") and `CiWaitingRolledUp` ("A thread under this one waits on CI checks. Drawn as the muted dashed ring.").
- [ ] 3.3 In `indicator()` in `crates/pi-remote-core/src/mirror.rs`, after the `rolled_up_running` branch and before `Failed`, map `Some(CiWaiting::Own)` to `CiWaiting` and `Some(CiWaiting::RolledUp)` to `CiWaitingRolledUp`. Do not change `pill_indicator` or `header.rs`.
- [ ] 3.4 Run the scenario's `Verified by` command, then `cargo test -p pi-remote-core --test mirror`, then `node scripts/check-cargo-test.mjs pi-remote-core typegen shell_types_generate_swift`, then `pnpm check:rust`. Commit and push.

## 4. iOS ring and demo rows

- [ ] 4.1 In `crates/pi-remote-core/src/demo.rs`, add the rows "demo-19" and "demo-20" after "demo-18", as design.md "Demo rows" says. Run `cargo test -p pi-remote-core --test demo`.
- [ ] 4.2 Write `testCiWaitingRowsShowTheCiRing` in a new file `apps/ios/PiUITests/DemoTests+CiMark.swift` (`extension DemoTests`), as the scenario in `specs/ios-app/spec.md` says. Swipe up, at most 3 times, until `thread-demo-20-title` is hittable, like `testLeadThatRunsAWorkflowShowsBothListsInOneRow`. Check the size with `XCTAssertEqual(mark.frame.width, 11, accuracy: 0.5)` and the same for height.
- [ ] 4.3 In `apps/ios/Pi/Views/ThreadRowView.swift`, add `struct CiWaitingRing` next to `RunningSpinner`, as design.md says. In `mark`, add `.ciWaiting` -> `CiWaitingRing().markLabel("Waiting for CI checks", id: thread.id)` and `.ciWaitingRolledUp` -> `CiWaitingRing(color: Theme.Palette.mutedStrong).markLabel("Waiting for CI checks in subthreads", id: thread.id)`.
- [ ] 4.4 In `apps/ios/Pi/Views/TaskPillRow.swift`, add `.ciWaiting, .ciWaitingRolledUp` to the `.none` case of `value` (giving "none") and to the `.none, .ready` case of `mark`.
- [ ] 4.5 Run the scenario's `Verified by` command. Then run, one at a time, `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkerPillsShowTheirModelMark` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testThreadRowsArchiveBySwipeAndLongPress`. Never run the whole PiUITests or DesktopE2ETests suite. Then run `node apps/ios/scripts/ios.mjs lint`. Commit and push.

## 5. Close

- [ ] 5.1 Run every `Verified by` command of this change once more. Review the diff for leftovers and simplify. Push.

## 6. After the merge: rebuild and restart the desktop

Run these only after the pull request is merged into `jk` and the primary checkout `/Users/janis.kirsteins/Projects/pi-gui` is on `jk` and pulled. They are a deployment step, not a scenario. Run them when no other pi-gui thread is running, or the quit waits for the user (see design.md "Deployment").

- [ ] 6.1 In the primary checkout, build to a side folder. `package:dir` writes into the running app's folder, so run its two steps with one more flag: `cd apps/desktop && pnpm run build && pnpm exec electron-builder --mac --dir --publish never -c.mac.extendInfo.PiGuiCommit=$(git rev-parse HEAD) -c.directories.output=release/next`. Check that `plutil -extract PiGuiCommit raw -o - release/next/mac-arm64/pi-gui.app/Contents/Info.plist` prints the merge commit (`git rev-parse HEAD`).
- [ ] 6.2 Write `/tmp/pi-gui-relaunch.sh`. It does, in order, and appends each step with a time to `/tmp/pi-gui-relaunch.log`:
  1. Sleep 30 seconds, so the run that started it can end.
  2. Find the pid of `/Users/janis.kirsteins/Projects/pi-gui/apps/desktop/release/mac-arm64/pi-gui.app/Contents/MacOS/pi-gui` with `pgrep -fx`. Send it `kill -TERM`.
  3. Poll every 5 seconds, for at most 10 minutes, until that pid is gone. If it is still there, log "quit blocked, likely the running-threads prompt; nothing changed" and exit 1. Never send SIGKILL.
  4. In `apps/desktop/release/mac-arm64`: if `pi-gui.app.previous` exists, rename it to `pi-gui.app.previous-<UTC yyyymmddHHMMSS>`. Rename `pi-gui.app` to `pi-gui.app.previous`. Rename `../next/mac-arm64/pi-gui.app` (that is `apps/desktop/release/next/mac-arm64/pi-gui.app`) to `pi-gui.app`. Delete nothing.
  5. Run `open /Users/janis.kirsteins/Projects/pi-gui/apps/desktop/release/mac-arm64/pi-gui.app`.
  6. Sleep 20 seconds. Run `node apps/desktop/scripts/check-running-build.mjs` in the primary checkout and append its output and exit code to the log.
- [ ] 6.3 Before you start the script, make a one-shot scheduled task (`create_scheduled_task`, `repeat: once`, `at` 5 minutes from now, `session_id: "current"`) with the instruction: "Read /tmp/pi-gui-relaunch.log. Run node apps/desktop/scripts/check-running-build.mjs in /Users/janis.kirsteins/Projects/pi-gui. Report whether pi-gui runs the merge commit." The relaunch ends this run, and the task brings this thread back after the restart.
- [ ] 6.4 Start the script detached, so the quit does not end it: `/usr/bin/perl -MPOSIX=setsid -e 'fork and exit 0; setsid(); open STDIN,"</dev/null"; open STDOUT,">>/tmp/pi-gui-relaunch.log"; open STDERR,">&STDOUT"; exec @ARGV' /bin/sh /tmp/pi-gui-relaunch.sh`. Then end the run.
- [ ] 6.5 When the scheduled task runs, confirm: the log shows every step, `check-running-build.mjs` prints `ok: ... runs commit <merge commit> with the phone addon`, and `pgrep -fx` finds the pi-gui process. If the quit was blocked, tell the user that a running thread held the quit prompt, and that the new build waits in `apps/desktop/release/next`.
- [ ] 6.6 The phone: Xcode Cloud builds every push to `jk` for TestFlight. Run `node apps/ios/scripts/ios.mjs testflight-status` in the primary checkout. Tell the user whether the build from the merge commit is ready for internal testers, so they can update the app in TestFlight.
