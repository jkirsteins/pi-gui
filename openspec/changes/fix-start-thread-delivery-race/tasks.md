## 1. Deterministic test first

- [x] 1.1 Create `apps/desktop/tests/unit/start-thread-delivery.spec.ts`. Start from the spike file `/tmp/spike-start-thread-artifacts/start-thread-delivery.spec.ts`, and format it with Prettier. It has three tests:
  - "a run whose events reach main after its prompt call returns is reported as started": the fake `deliverBackgroundInstruction` emits a "running" `sessionUpdated`, then resolves. 20 ms after the tool call starts, the test emits the custom item whose `threadMessage.id` is the id the fake received, then an assistant message, then `sessionUpdated` idle. It expects `details.error` to be undefined.
  - "a prompt that never reached the thread is still reported as not delivered": the fake resolves without any event. It expects `details.error` to contain "its prompt was not delivered".
  - "a run that fails after its prompt call returns is still reported as not delivered": the fake emits "running" and resolves. Later the test emits `runFailed` with the message "scripted failure" and sets the status to failed. It expects the error to contain "its prompt was not delivered" and "scripted failure".
- [x] 1.2 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/start-thread-delivery.spec.ts`. On the current code, the first and third tests fail and the second passes. Commit the test together with this OpenSpec change.

## 2. Fix the delivery check

- [x] 2.1 In `launchPromptDelivery` (`apps/desktop/electron/orchestration/app-store-orchestration.ts`):
  - Add `let submissionEnded = false;` next to `waitingFinished`.
  - Put the message "The ${subject} prompt submission completed without starting a run or producing a response." in one `const` inside the function, and use it in both places below.
  - In the success handler of `submission.then`, after `acknowledgeCurrentState()`: if the call has not settled, no `runningTimer` is armed, and `store.sessionFromState(childRef)?.status === "running"`, set `submissionEnded = true` and return. Add one short comment: the run's events are still on their way; they end with its idle or failure update. Otherwise keep the current `finish(new Error(...))`.
  - In the `subscribeToSessionEvents` listener, after `acknowledgeCurrentState()`: if `submissionEnded && !settled && !runningTimer && store.sessionFromState(childRef)?.status !== "running"`, call `finish(new Error(<the const message>))`.
  - Change nothing else: keep the `runFailed` and `sessionClosed` branches, `CHILD_START_TIMEOUT_MS`, `CHILD_RUNNING_FAILURE_GRACE_MS` and `initialPromptDeliveryStatus` as they are.
- [x] 2.2 Run the unit file again: all 3 tests pass. Run `pnpm --filter @pi-gui/desktop run typecheck`. Commit and push. Open the draft pull request against `jk`.

## 3. Repeated whole-file run

- [x] 3.0 In `apps/desktop/tests/core/start-thread-tool.spec.ts`, test "a user message sent before the start_thread prompt is delivered comes after it": give the poll for "Early send 6E" (`s.findSession(await s.state(), "Early send 6E") !== undefined`) the option `{ timeout: 60_000 }`, the same bound as the thread-start poll in the first test of the file. Format with Prettier. Then the scenario "The wait for a started thread to appear has the 60 s thread-start bound" passes: its check fails on the current file and passes after this edit.
- [x] 3.1 Run the "Four whole-file runs of the real app report every start_thread start as started" scenario's command. Its exit code is 0. List any other failures in the pull request description, with the machine's load average. A failure because the app exits slowly after `will-quit` is TASK-466, not this change.
- [x] 3.2 Run the existing scenario checks of `openspec/specs/start-thread-tool/spec.md` that are in this file, and `apps/desktop/tests/core/same-project-thread-messages.spec.ts` (it uses `send_message_to_thread` to idle threads through the same function).
