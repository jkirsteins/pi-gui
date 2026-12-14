## 1. Driver: end a run at the step boundary and resume it

- [x] 1.1 Write `packages/pi-sdk-driver/test/thread-pause.test.mts` with the tests "a pause waits for the step and makes no next request" and "a resumed run sends the saved step once, also after a restart", using the fixture pattern of `pi-boundary-lifecycle.test.mts` (scripted `streamFunction`, a custom gated tool, `restartedDriver()`, and for the fourth session an extension whose `agent_before_settle` returns `{ continue: true }` once, as `pi-boundary-lifecycle.test.mts` does). Run them and see them fail.
- [x] 1.2 Add `packages/pi-sdk-driver/src/compat/pi-step-end.ts` (`installStepEnd`, design decision 1) and install it on every `AgentSession` the supervisor adopts.
- [x] 1.3 Add `requestPause`, `resumeAfterPause`, `cancelCurrentRun(..., { keepQueue })` and `RunCompletedEvent.endedByPause` to `packages/session-driver/src/types.ts`, `SESSION_METHODS` in `packages/pi-sdk-driver/src/process/protocol.ts`, `PiSdkDriver`, `SessionSupervisor` and `apps/desktop/electron/runtime/runtime-driver.ts`. Keep pi's queue empty while `pauseRequested` (`queueWithPi` hands nothing to pi). Both tests in 1.1 pass with the commands in their scenarios' `Verified by` lines.
- [x] 1.4 Extend `pi-compat-boundary.test.mts` if it lists the compat seams, so the new seam is covered. Commit with the OpenSpec change folder, push, and open a draft pull request against `jk`.

## 2. Pause store and pause owner

- [x] 2.1 Write `apps/desktop/tests/unit/thread-pause.spec.ts` with "a pausing tree records which runs to continue and how", "the pause file decodes strictly and is never overwritten when bad", "a saved queue keeps its attachments and is never overwritten when bad" and "a pause on a workflow thread covers its running leads and starts no new lead" (the last one waits for 4.1 to pass). See them fail.
- [x] 2.2 Add `apps/desktop/electron/thread-pause/pause-store.ts` (with the saved queues of decision 2a), `pause-tree.ts` and `pause-owner.ts` (design decision 2). The first three tests pass with their `Verified by` commands.
- [x] 2.3 Wire the owner into `app-store.ts`: `runCompleted` -> `runEnded`, a status change to running -> `runStarted`, `onProcessLost` -> `processLost`, load at startup with the saved queues put into `queuedComposerMessagesBySession`, the queue save on every change in `updateQueuedComposerMessages`, the hand-over to the driver on open with `handedOver` (decision 2a), and `flushPersistence` waits for the store. In `onProcessLost`, skip `moveQueuedMessagesToDraft` for a thread in a pausing or paused tree. Add the `thread-pauses.json` and `thread-pause-queues/` owner to "Persistent data" in `docs/architecture.md`. Run `pnpm typecheck`.

## 3. Nothing starts in a paused tree

- [x] 3.1 Add "the turn gate holds every start of a paused tree" to `apps/desktop/tests/unit/turn-gate.spec.ts`. See it fail.
- [x] 3.2 Add `isPaused` to `TurnGateFacts`, the `TurnStartPaused` rejection and `isTurnStartPaused` (design decision 3). The new test and the existing `turn-gate.spec.ts` unit tests pass, including "the gate counts running turns without an open question and grants held starts in order".
- [x] 3.3 Route sends to a pausing or paused tree into the queue: `queueForRunningTurn` for the user's send, `alwaysQueue` and the `TurnStartPaused` fallback in `deliverBackgroundInstruction` (`app-store-composer.ts`). Run `pnpm typecheck`.

## 4. Notices and workflows

- [x] 4.1 Change `nextStarts(workflow, held)` and its caller in `app-store-workflows.ts` (design decision 5). The test "a pause on a workflow thread covers its running leads and starts no new lead" in `apps/desktop/tests/unit/thread-pause.spec.ts` passes with its `Verified by` command, and the existing `workflow-scheduler.spec.ts` unit tests pass.
- [x] 4.2 Skip the completion notice for a child listed in a paused tree, at run end and in `reportInterruptedChildRuns`, and keep its `noticeDue` (design decision 4). The check is the e2e scenarios in groups 5 and 7.

## 5. Thread header, sidebar and the e2e checks for one tree

- [x] 5.1 Let `apps/desktop/tests/helpers/scripted-openai-server.ts` hold a tool-call reply until a promise settles (add `hold?: Promise<void>` to the `tool` and `tools` replies).
- [x] 5.2 Write `apps/desktop/tests/core/thread-pause.spec.ts` with "a parent and its child pause together and resume together", "messages to a paused tree wait in the queue and arrive once on Resume" (bind the scheduled task to C with `create_scheduled_task` and `session_id: "current"`, and fire it with `fireDueScheduledTasks`, as `turn-gate.spec.ts` does), "stop now pauses at once and Resume says the step was cut off" and "a crash during a pause keeps the queue and Resume delivers it once" (A and its child C share A's runtime process; install the runtime fixture extension with `installRuntimeFixtureExtension` from `tests/helpers/runtime-process-fixture.ts` and use its `crash_on_signal` tool). See them fail.
- [x] 5.3 Add the contract fields and IPC calls, `thread-pause-chip.tsx`, the indicator variants and status marks, CSS and strings (design decision 7, first five bullets). The four tests pass with their `Verified by` commands.
- [x] 5.4 Run the existing `apps/desktop/tests/core/runtime-process.spec.ts` test "queued messages go back to the composer after a crash and are not sent" with its command in `openspec/specs/runtime-recovery/spec.md`; it still passes. Run the existing `apps/desktop/tests/core/turn-gate.spec.ts` and `child-completion-notice` core tests with the commands in `openspec/specs/turn-slots/spec.md`, `openspec/specs/load-pause/spec.md` and `openspec/specs/child-completion-notice/spec.md`. They pass. Commit and push.

## 6. Pause all and Resume all

- [x] 6.1 Add "pause all pauses running trees only and resume all resumes them" to `thread-pause.spec.ts`. See it fail.
- [x] 6.2 Add the "Pause all" button and the paused banner with "Resume all" in `sidebar.tsx`, `pauseAll` and `resumeAll` in the owner, and their IPC calls. The test passes. Commit and push.

## 7. Quit

- [x] 7.1 Change `close()` in `apps/desktop/tests/helpers/electron-app.ts` to answer the thread quit prompt with Quit now unless `globalThis.__piQuitPromptAnswered` is set (design decision 6). Run `apps/desktop/tests/core/app-quit.spec.ts` and the child-completion-notice test "a worker run cut off by quitting is reported after restart" with their spec commands; they still pass once 7.3 lands.
- [x] 7.2 Add "pause and quit waits for the step, and the tree comes back paused with its queue" and "quit now during the wait leaves the tree paused and cut off" to `thread-pause.spec.ts`, and "quit now in the quit prompt exits within 5 s and pauses nothing" to `apps/desktop/tests/core/app-quit.spec.ts`. Each test sets the marker and answers the prompt with its own `dialog.showMessageBox` wrapper, like `mockPromptAnswers` in `project-runs.spec.ts`. Paste the PNG image as the existing runtime-process test "queued messages go back to the composer after a crash and are not sent" does, and check the queued image with `.queued-composer-attachment--image` inside the `queued-composer-message` row. See them fail.
- [x] 7.3 Add the `quitThreads` state, the prompt, `pauseForQuit`, the wait, the `quitNow` IPC call, and the wait notice (design decision 6, and the last bullet of decision 7). The three tests pass with their `Verified by` commands, and the existing `app-quit.spec.ts` scenario passes with `--repeat-each 8`.

## 8. Close out

- [x] 8.1 Run `pnpm check` and fix what fails.
- [x] 8.2 Run every `Verified by` command in `openspec/changes/thread-pause/specs/` and confirm each passes. Verify the pause, Stop now, Resume and Pause and quit flows on the real Electron app with the desktop verification skill (`.agents/skills/verify-pi-gui/SKILL.md`), and record what was checked in the pull request.
- [x] 8.3 Review the diff for unused code, duplicate paths and shortcuts, simplify, rerun the affected checks, commit and push.
