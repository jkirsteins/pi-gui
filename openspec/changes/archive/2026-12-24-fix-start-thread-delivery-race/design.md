# Design

## Context

`start_thread` (`startThreadToolResult` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`) creates the thread. Then it sends the prompt through `sendMessageToThreadToolResult(..., { startingPrompt: true })`. For an idle recipient that calls `launchPromptDelivery`. The send (`store.deliverBackgroundInstruction` -> driver `sendUserMessage` -> pi `sendCustomMessage`) resolves only when pi's turn ends.

When the send resolves, `launchPromptDelivery` calls `initialPromptDeliveryStatus`. That function looks in the app's transcript (`store.transcriptFor`) for the custom item whose `threadMessage.id` matches. It reports "responded" if a reply follows the item. It reports "running" if the thread is running. If the item is missing and no "running" timer is armed, the call fails with "The thread prompt submission completed without starting a run or producing a response." `start_thread` wraps that as "The thread ... started, but its prompt was not delivered: ...".

How events and the reply travel (`packages/pi-sdk-driver/src/session-supervisor.ts`, `packages/pi-sdk-driver/src/process/runtime-host.ts`, `apps/desktop/electron/application/app-store.ts`):

- Before the prompt, `sendCheckedMessage` sets the status to running and `await`s `emit(sessionUpdated running)`. `emit` awaits each listener. In process mode the listener resolves only when main acknowledges the event (`eventAck`), and main acknowledges only after `handleSessionEvent` has applied it. So the app always shows the thread as running before pi starts the run.
- pi's own events (the custom message item, the reply, the run's end) go through `handleAgentEvent` -> `queueDriverEvents`. That queue posts one event, then waits for main's acknowledgement before the next one. pi's agent loop does not wait for this queue.
- The reply to `sendUserMessage` is a separate RPC message. It is posted as soon as pi's call returns, so it can overtake the events still in the queue.
- The run's last update (idle, `runCompleted` or `runFailed`) is queued after its transcript items, on the same ordered queue.

So when main is slow to apply events (under load), the send can return while main still shows the thread as running with an empty transcript.

## Reproduction and evidence

Spikes ran in throwaway copies of this worktree: `/tmp/spike-start-thread/repo` and `/tmp/spike-start-thread2/repo` (base `9d7b288e1`). Both had a trace added to `launchPromptDelivery`. The trace logs each session event the delivery saw, with its time, and main's status and transcript when the send returned. The machine's load average was about 345 to 385 during all runs.

1. **Natural repro.** The brief's command with `--repeat-each=8 --workers=2` (104 tests): 8 failed, 96 passed. 3 failures were "its prompt was not delivered" (the tests at line 357 twice and line 564 once). The trace has the same signature for each. When the send returned, main had seen only `sessionUpdated/running` events and no `transcriptItemAppended/custom`. Main's state was `{"status":"running","transcript":[]}`. Example: send returned at 1285 ms; events seen: idle at 42 ms, then running at 169, 1007, 1086, 1176 and 1240 ms. In another delivery the send returned 1 ms after the custom item arrived, so it escaped by a hair. No trace showed a transcript that had the item and then lost it, so a transcript reload is not the cause.
2. **Forced repro on the real app.** In the second copy, main waited 3 s before it handled a `transcriptItemAppended` event that carries a `threadMessage`. The test "start_thread in a folder that is not a git repository starts a Local thread" then failed every time with the exact message. The send returned at 327 ms. Main's state was `{"status":"running","transcript":[]}`, and 300 ms later it was the same. This shows that pi's run ends and the send returns while the events still wait.
3. **Other failures in the same run** (5 of 104) have a different cause. Three 2-minute test timeouts and one quit error are all in teardown. The playwright traces show that the test body ended 10 to 21 s in, and then closing the app hung. The quit error says "The app reached will-quit but did not exit within 120 s". One was a 5 s poll timeout at line 195 of the test file. None of them is a delivery misreport. They are out of scope (see "Left out"). An earlier run with `--repeat-each=4 --workers=1` (52 tests) had no misreport and 2 failures of the same teardown kind.
4. **Deterministic unit repro.** `/tmp/spike-start-thread2/repo/apps/desktop/tests/unit/start-thread-delivery.spec.ts` drives `createOrchestrationOwner(...).startThreadToolResult` with a fake host. The fake's `deliverBackgroundInstruction` emits a "running" update, resolves, and only after the send returned emits the thread-message item, an assistant reply and idle. On the current code, the first test fails with "The thread ws:started started, but its prompt was not delivered: The thread prompt submission completed without starting a run or producing a response." The run-failure test also fails on the current code: the result has only the generic message, not the run's error.
5. **Fix spike.** With the change below in the second copy, all 3 unit tests passed. The forced 3 s e2e repro also passed: the send returned at 417 ms with an empty transcript, and the tool then reported "responded" at 3421 ms, when the delayed events arrived.

Verdict: a product bug. The delivery check decides on main's state when the runtime's reply arrives, but that reply is not ordered behind the run's events.

## Decision

Fix the check in `launchPromptDelivery`, not the event order.

- When the send resolves and `acknowledgeCurrentState()` neither settled nor armed the running timer:
  - If `store.sessionFromState(childRef)?.status === "running"`, set a flag `submissionEnded = true` and return. Do not fail.
  - Otherwise fail at once with the existing message, as today.
- In the session event listener, after `acknowledgeCurrentState()`: if `submissionEnded` is set, the call has not settled, no running timer is armed, and main no longer shows the thread as running, fail with the existing message.
- `runFailed` and `sessionClosed` with reason `failed` keep their own handling in the listener, so a run that fails after the send returned is reported with its error.
- The overall `CHILD_START_TIMEOUT_MS` (10 s) still bounds the wait.

Why this is sound: main applies the pre-prompt "running" update before pi starts the run (point 1 of Context). If main still shows running when the send returns, the run's events, which end with its idle or failure update, have not all been applied. Once main shows the thread as not running, every event of the run has been applied. So the check then sees the full run.

### Alternative rejected: make `sendUserMessage` wait for the event queue

`cancelCurrentRun` already does `await record.eventQueue` so its reply comes after its idle update. The same line in `sendCheckedMessage` would order the send's reply behind the run's events, for every caller. It was rejected:

- `packages/pi-sdk-driver/test/thread-messages.test.mts` and `test/queue-after-settle.test.mts` hold `runCompleted` in a listener and then `await sendUserMessage`. They test the window where pi has settled but the app still shows the run as running. With the change, those awaits would wait for the hold, and both tests would need to be rewritten.
- Any app path that awaits a send while it handles an event of the same thread would deadlock. None was found, but proving that across the app is larger than this fix.
- The repository asks to keep `pi-sdk-driver` thin. The app-side fix touches one function.

## Side effects

- `create_child_thread` and `send_message_to_thread` to an idle recipient share `launchPromptDelivery`, so they get the same fix.
- TASK-271 (merged TASK-133) describes a cross-project `send_message_to_thread` whose recipient starts running during `ensureSessionReady`: the message is queued and the sender is told it failed. With this change, that case waits for the queued message to appear instead of failing at once. The change does not claim to fix TASK-271, and TASK-271 keeps its own scope.
- A send that returns while the thread stays "running" but never shows the prompt now fails after the 10 s timeout ("did not acknowledge its prompt within 10000ms"), not at once. No such case was seen.

## Review bar

The checks prove:

- The delivery decision in `launchPromptDelivery`, with the race forced deterministically: events that arrive after the send returned give a started result.
- Real failures still give "not delivered": a prompt that never reached the thread, and a run that fails after the send returned, with its error.
- The poll for "Early send 6E" has the 60 s thread-start bound. This is a static check of the test file. It proves the bound is set, not that 60 s is always enough.
- The real app's event order holds up the fix. The unit tests use a fake host, so they take as given the order the fix relies on (see "Why this is sound"): main applies the "running" update before pi starts the run, main applies the run's last update after its transcript items, and listeners run after main applied each event. Only the e2e run goes through the real driver, runtime process and main event queue. Repeated whole-file runs of it show that the real app reports each `start_thread` start as started. Its timing varies from run to run, so it can miss a rare break in that order. The unit tests are the deterministic proof of the decision logic.

The checks leave out (accepted risk):

- Electron's slow exit after `will-quit` under extreme machine load (TASK-466), and any other failure that is not a misreported delivery. The repeated-run check ignores them on purpose.
- `create_child_thread` and `send_message_to_thread` to an idle recipient are not tested separately. They run the same function.
- The 10 s timeout path for a thread that stays running without the prompt.
- The driver and runtime event order, which this change does not touch.

## Scope round 2: the other failures under load

The user chose to require that the whole file exits 0 in the repeated run. So the other failures were investigated too. They have two causes, and neither is a delivery misreport.

### Run 3: the file with the delivery fix

Spike copy `/tmp/spike-start-thread/repo` with the delivery fix and a quit probe in the test harness. The probe logs the time from `will-quit` to exit for every quit. If the app is still alive 20, 50 and 85 s after `will-quit`, it records `ps` of the process group, `lsof` and a 3 s `sample` of the main process. The run used the brief's command with `--repeat-each=8 --workers=2`, at load average 600 to 1000 (other threads on the machine), and the disk was full for a while.

- 98 passed and 6 failed. 0 of 103 deliveries were misreported (102 "responded", 1 "running").
- 5 failures come from the app taking too long to exit after `will-quit`:
  - 3 hit the test's 120 s limit while `harness.close()` waited;
  - 1 hit the harness's 120 s kill ("reached will-quit but did not exit within 120 s");
  - 1 failed in that same path with `TypeError: Cannot read properties of undefined (reading '_object')` at `electronApp.process()` in `apps/desktop/tests/helpers/electron-app.ts`.
- Quit times after `will-quit`: 103 quits, median 10.1 s, maximum 173.8 s, and 21 over 60 s.
- 1 failure was the default 5 s poll at line 469 of the test file ("Early send 6E" did not appear in the app state). See "The 5 s poll" below.

### The slow exit after `will-quit` is outside pi-gui

- **What main does.** All probe samples look the same. Main is alone in its process group: no renderer, GPU, network or runtime process is left. Main is runnable (`R`) at 0 % CPU. Every thread waits (`mach_msg`, `kevent`, condition waits), and none does file I/O. One thread is still at `_pthread_start`, and two are in `__bsdthread_ctl` (a new thread setting its priority). The listing of open files shows no database or storage file. So main is not working and not blocked on pi-gui code. It waits for the scheduler.
- **pi-gui code cannot run then.** As TASK-62's design (`openspec/changes/archive/2026-12-11-quit-promptly-with-open-connections/design.md`) found, Node has already emitted `exit` at `will-quit`. pi-gui's own quit work ends before `will-quit`.
- **A bare Electron app shows the same slow exit.** `/tmp/spike-bare-electron` holds a minimal app with the same Electron 37.10.3 binary: one hidden window, `app.quit()` after 1.5 s, and no pi-gui code. It ran in sequence while run 3 loaded the machine.
  - Without the `DIPS` switch: 8 runs took 10.9 to 309.7 s after `will-quit`, and 5 of them took over 60 s. All exited with code 0.
  - With `--disable-features=DIPS`, as pi-gui uses: 6 runs took 0.5 to 114.2 s, and 3 of them took over 50 s.

Verdict: the slow exit is Electron's and Chromium's own teardown on a machine whose load is 60 to 100 times its core count. It is not in pi-gui, and nothing pi-gui runs after `will-quit` can shorten it. The only ways around it in the app are a watchdog that kills main after `will-quit`, or longer test bounds. TASK-62 rejected the watchdog: Chromium writes the renderer's Local Storage (theme, pane widths, thread switcher order) after `will-quit`, so a kill can lose or corrupt it. Longer bounds do not help: the bare app took up to 310 s. This change therefore does not fix the slow exit. The user chose to file it as TASK-466. Scenario 3 checks only that no test fails with "its prompt was not delivered", and it ignores other failures on purpose.

### The 5 s poll

- In run B (the first repeated run), the 5 s poll at line 195 of the test file was the delivery bug. The trace has a misreport for "Parser crash 7K" in that test. The tool result then said "...not delivered", not "Started thread", so the poll could never match. The delivery fix covers it.
- In run 3, the poll at line 469 waits with the default 5 s for the started thread "Early send 6E" to appear. That poll covers the whole thread start: the primary checkout lookup, `git worktree add`, session creation and the runtime spawn. The same step at line 186 already waits up to 60 s. This is a test bound that is too tight for the step it covers, not a product bug and not a retry. The fix gives the poll at line 469 the same `{ timeout: 60_000 }` as line 186.

## Left out

- The slow Electron exit after `will-quit` under extreme load. It is outside pi-gui (see "Scope round 2"). It is filed as backlog TASK-466.
- Retries in tests. The user excluded them.
- The driver-side ordering fix (see "Alternative rejected").
- TASK-271's scope.
