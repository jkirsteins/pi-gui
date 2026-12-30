## 0. Start

- [x] 0.1 Read `design.md` first and use its names. Run `git fetch origin jk && git merge origin/jk`; never rebase. Run `pnpm install` once at the root. If `jk` has taken version 19, use the next one in the spec, the code and the tests. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

In each group, write the test first and see it fail. The names of the tests are in "Scenario checks".

## 1. The shared rule (Decision 1)

- [x] 1.1 Write the test in `crates/pi-client-core/tests/thread_actions.rs`. Implement `pause_action`, the menu entries and the wasm exports. Run the scenario of `shared-client-core`.
- [x] 1.2 Add the facts function, the menu flags and the names to `contracts/thread-action-facts.ts`. Run `thread-actions-parity.spec.ts`; its stored digests must not change.

## 2. The Mac's menu (Decision 2)

- [x] 2.1 Write the two new tests in `apps/desktop/tests/core/thread-pause.spec.ts` with its rig. Hold and fail the pause by replacing main's handler through `ipcMain._invokeHandlers`, as `stop-running-prompt.spec.ts` does.
- [x] 2.2 Implement Decision 2. Write the test of the full disk in `tests/unit/thread-actions.spec.ts`. For the palette, open it as `tests/core/command-palette.spec.ts` does. Run all scenarios of `thread-pause`, all of `thread-menu.spec.ts` and `thread-actions.spec.ts`, and `node scripts/check-client-core-owner.mjs`.

## 3. The protocol (Decision 3)

- [x] 3.1 Write the test in `crates/pi-remote-protocol/tests/summary.rs`. Add the fields, the actions and version 19. Change the tests that name version 18 as the highest (`grep -rn "18" crates/pi-remote-protocol/tests crates/pi-remote-core/tests`). In `large_images.rs`, check that the range includes 18.
- [x] 3.2 Update the README: the versions, the two fields and the two actions. Regenerate the types with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Run `cargo test --locked -p pi-remote-protocol`.

## 4. The desktop's side of the phone (Decision 4)

- [x] 4.1 Write the tests in `phone-projection.spec.ts` and `tests/core/remote-api.spec.ts`. Implement Decision 4. Run both scenarios, and all of `phone-commands.spec.ts`, `phone-projection.spec.ts` and `remote-api.spec.ts`.

## 5. The phone core (Decision 5)

- [x] 5.1 Write the test in `crates/pi-remote-core/tests/mirror.rs` and the two in `tests/archive.rs`. Implement Decision 5. Run the scenarios of `remote-client-core` and `cargo test --locked -p pi-client-core -p pi-client-wasm -p pi-remote-core`.

## 6. The phone's screen (Decisions 6 and 7)

- [x] 6.1 Extend `crates/pi-remote-node/examples/fake_desktop.rs`. Write `testARowPausesAndResumes` and `testPausingAndDiskPausedThreadsShowTheirMarks` in `FakeDesktopTests.swift`. Read the title as `testTheSubtitleShowsTheMark` does. Drag by coordinates for the full swipe, from 10 points inside the row to its other edge.
- [x] 6.2 Implement Decision 6. Run both scenarios, all of `FakeDesktopTests`, and `node apps/ios/scripts/ios.mjs lint`. Look at screenshots of the paused, pausing and swiped row in light and dark mode, and at the largest text size.

## 7. Finish

- [x] 7.1 Run every command of "Scenario checks", `pnpm check` and `pnpm check:ios`. Review the diff for unused code. Commit and push.

## Review fix round 1

Review of PR #320 at 31ccdc013. Two BLOCKING findings: the first accepted; the second accepted as a fault of the contract, with no code change for the error itself. See `design.md`, "Review fix round 1". Write each test first and see it fail.

- [x] R1.1 (finding 1, rule 2: the answer is not the real result) In `resumeAfterPause` of `packages/pi-sdk-driver/src/session-supervisor.ts`, remove `resolveStarted()` from `sending.finally`. Keep the reset of `handQueueOnRunStart` there. `Promise.race` then rejects when the send rejects first, and resolves when the send ends.
  - Test in `packages/pi-sdk-driver/test/thread-pause.test.mts`: "a resume that cannot start rejects and can be tried again", with both cases of the scenario. For the extension, `before_agent_start` sets `event.systemPromptOptions.selectedTools = undefined` while a flag is on. For the credential, let the fixture name its provider `anthropic` with no `apiKey`, write an `api_key` entry for it to `auth.json`, and empty that file before the resume. Unset `ANTHROPIC_API_KEY` in the test. A trial in the scratch folder (`spike2/packages/pi-sdk-driver/test/spike3.test.mts`) did both cases: both resumes resolve on the old code and reject with the fix.
- [x] R1.2 (finding 1, the second Resume) Add `readonly resumeNotStarted?: true` to `RunFailedEvent` in `packages/session-driver/src/types.ts`, with a one-line comment. In the catch of `sendCheckedMessage` that emits `runFailed`, set it when `record.handQueueOnRunStart` is still set. In `app-store.ts`, case `runFailed`, call `threadPauses.runEnded` only without it. Keep the rest of the case.
- [x] R1.3 (both findings, end to end) Test in `apps/desktop/tests/core/remote-api.spec.ts`: "a phone resume whose run cannot start says why and can be tried again". Install the extension of R1.1 with the `seed` option, and let a file turn the failure on, as `send-gate-extension.ts` does with its gate. Check that the test fails with only R1.1 or only R1.2 undone. If it passes without R1.2, because the event came first or last by chance, say so in the report.
- [x] R1.4 (finding 2) No code change. The requirement text is corrected.
- [x] R1.5 Rebuild the packages. Run the two new commands of "Scenario checks", all of `thread-pause.test.mts`, `tests/unit/thread-pause.spec.ts`, `tests/core/thread-pause.spec.ts` and `tests/core/remote-api.spec.ts`, and `pnpm check`. Commit the change folder with the fix, and push.

## Scenario checks

### thread-pause

#### Pause and Resume on a top-level thread cover its whole tree

- A parent and its child pause together and resume together: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "a parent and its child pause together and resume together"`
- A pause on a workflow thread covers its running leads and starts no new lead: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-pause.spec.ts -g "a pause on a workflow thread covers its running leads and starts no new lead"`

#### The thread menu offers Pause and Resume

- The sidebar's thread menu pauses and resumes a thread that is not open: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "the row menu pauses and resumes a thread that is not open"`
- A slow pause from the menu shows progress on the row, and a failed one its error: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "a slow pause from the row menu shows progress on the row, and a failed one its error"`
- The menu names the resume of a thread that a full disk paused: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-actions.spec.ts -g "the menu names the resume of a thread that a full disk paused"`

#### A Resume that cannot start a run fails and keeps the pause

- The driver reports a resume that did not start: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "a resume that cannot start rejects and can be tried again" packages/pi-sdk-driver/test/thread-pause.test.mts'`

### shared-client-core

#### The core decides which pause action a thread offers

- The pause action follows the pause facts: `node scripts/check-cargo-test.mjs pi-client-core thread_actions the_pause_action_follows_the_pause_facts`

### remote-protocol

#### Threads carry their pause and can be paused and resumed from version 19

- The pause fields and actions have the documented JSON and older JSON is unchanged: `node scripts/check-cargo-test.mjs pi-remote-protocol summary the_pause_fields_and_actions_have_the_documented_json`

#### Large images are asked for with a flag from version 18

- The large flag has the documented JSON and older JSON is unchanged: `node scripts/check-cargo-test.mjs pi-remote-protocol large_images the_large_flag_has_the_documented_json`

### desktop-remote-api

#### The desktop sends each thread's pause to the phone

- Each row carries its pause and its pause action: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "each row carries its pause and its pause action"`

#### The desktop takes pause and resume from the phone

- A phone pauses and resumes a thread, and an action that is not offered is refused: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone pauses and resumes a thread, and an action that is not offered is refused"`

#### A phone resume that cannot start a run is answered with the reason

- A phone resume whose run cannot start says why and can be tried again: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone resume whose run cannot start says why and can be tried again"`

### remote-client-core

#### Thread rows show the pause and offer the desktop's pause action

- Rows get the pause mark and the pause action: `node scripts/check-cargo-test.mjs pi-remote-core mirror rows_get_the_pause_mark_and_the_pause_action`

#### A pause or resume shows at once and gives way to the desktop's state

- A tapped pause shows Pausing until the desktop answers with its state: `node scripts/check-cargo-test.mjs pi-remote-core archive a_tapped_pause_shows_pausing_until_the_desktop_answers_with_its_state`

#### A refused pause or resume shows in the project header

- A refused pause shows why, and a lost connection ends the early mark: `node scripts/check-cargo-test.mjs pi-remote-core archive a_refused_pause_shows_why_and_a_lost_connection_ends_the_early_mark`

#### Rows and pills show the quiet mark after every higher mark

- Rows get the quiet mark and higher marks win: `node scripts/check-cargo-test.mjs pi-remote-core mirror quiet_mark_rows_get_their_mark_and_higher_marks_win`
- Pills get the quiet mark and higher marks win: `node scripts/check-cargo-test.mjs pi-remote-core task_threads pills_get_the_quiet_mark_and_higher_marks_win`

### ios-app

#### The thread list pauses and resumes a thread by a swipe or a long press

- On the simulator, a row pauses with a full swipe and resumes with a short one: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testARowPausesAndResumes`
- On the simulator, a pausing thread and one paused by a full disk show their marks: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testPausingAndDiskPausedThreadsShowTheirMarks`
