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

## Review fix round 1

Both findings are accepted. One design fixes both: once the send has returned, pi's turn is over. So the check no longer uses the 1 s running grace timer. It waits for the run's last update, which comes after the run's transcript items and its failure, if any. A complete, tested version of the code below is in `/tmp/spike-start-thread-artifacts/review-round1/app-store-orchestration.diff` and `/tmp/spike-start-thread-artifacts/review-round1/start-thread-delivery.spec.diff` (diffs against this branch at `8353c648c`). Apply them, or make the same edits by hand.

- [x] R1.1 (finding 1, rule 1: demonstrated defect. Reproduced: the reviewer's test fails on the PR code with "Started thread" in place of "scripted failure".) In `launchPromptDelivery` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`:
  - Add a function inside `launchPromptDelivery`: `function promptShown(): boolean { return store.transcriptFor(childRef).some(isPrompt); }`.
  - Add a function inside `launchPromptDelivery`, `acknowledgeAfterSubmission(): void`, with one short comment line: the turn is over, so only the run's own events are left; they end with its idle or failure update. Its body runs in a `try`:
    - `const status = initialPromptDeliveryStatus(store, childRef, isPrompt, subject);`
    - if `status === "responded"`, call `finish(status)`;
    - else if `store.sessionFromState(childRef)?.status !== "running"`, call `finish(promptShown() ? "running" : new Error(noRunMessage))`;
    - else do nothing (keep waiting).
    - The `catch` calls `finish(error instanceof Error ? error : new Error(errorMessage(error)))`, the same as `acknowledgeCurrentState`.
  - In the `subscribeToSessionEvents` listener, keep the `runFailed` and `sessionClosed` branches. Replace everything after them with `if (submissionEnded) acknowledgeAfterSubmission(); else acknowledgeCurrentState();`. This removes the `submissionEnded && !settled && !runningTimer && ...` block.
  - In the success handler of `submission.then`, after the `if (settled) return;` check, replace the rest with: `submissionEnded = true;`, then clear `runningTimer` if it is set (`clearTimeout(runningTimer); runningTimer = undefined;`), then `acknowledgeAfterSubmission();`.
  - In the `CHILD_START_TIMEOUT_MS` timer, call `finish(submissionEnded && promptShown() ? "running" : new Error(<the existing "did not acknowledge its prompt within ..." message>))`. Without this, a shown prompt whose last update lags past 10 s would be reported as not delivered, which breaks the requirement "A started thread whose events reach the app late is reported as started".
  - Keep `acknowledgeCurrentState`, `CHILD_RUNNING_FAILURE_GRACE_MS` and the grace timer for the time before the send returns. Keep `initialPromptDeliveryStatus` as it is.
- [x] R1.2 (finding 1, test) In `apps/desktop/tests/unit/start-thread-delivery.spec.ts`, add the test "a run that fails more than a second after its prompt shows is still reported as not delivered". This is the reviewer's repro:
  - the fake emits "running" and resolves;
  - 20 ms after the call starts, the test emits an update that adds the thread-message custom item while the status stays running;
  - 1200 ms later, it emits `runFailed` with "scripted failure" and sets the status to failed;
  - it expects `details.error` to contain "its prompt was not delivered" and "scripted failure".

  It fails on the PR code, because the 1 s grace timer reports "Started thread" first. Its name matches scenario 2's `-g "is still reported as not delivered"`.
- [x] R1.3 (finding 2, rule 3: a check misses a failure the review bar covers, "a prompt that never reached the thread". Reproduced: with the listener's no-evidence branch changed to `finish("running")`, scenario 2's check still passed.) In the same file, add the test "a thread that stops running without showing the prompt is still reported as not delivered":
  - the fake emits "running" and resolves;
  - 20 ms later, the test emits `sessionUpdated` idle and sets the status to idle, with no custom item;
  - it expects `details.error` to contain "its prompt was not delivered".

  With the R1.1 code, changing `new Error(noRunMessage)` in `acknowledgeAfterSubmission` to `"running"` makes this test fail. The test "a prompt that never reached the thread ..." fails too, because both paths now run the same function. Its name matches scenario 2's grep.
- [x] R1.4 (regression test for the timeout change in R1.1) In the same file, add the test "a shown prompt whose run's last update is still on its way at the time limit is reported as started", with `test.setTimeout(30_000)`:
  - the fake emits "running" and resolves;
  - 20 ms later, the test emits an update that adds the thread-message custom item while the status stays running;
  - nothing else is emitted;
  - it expects `details.error` to be undefined.

  It takes about 10 s. Without the timeout change it fails with the "did not acknowledge" error.
- [x] R1.5 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/start-thread-delivery.spec.ts`: 6 tests pass (designer spike: 6 passed). Run `pnpm --filter @pi-gui/desktop run typecheck` and Prettier on both files. Run scenario 1's and scenario 2's checks. Commit and push.

Refuted findings: none.
