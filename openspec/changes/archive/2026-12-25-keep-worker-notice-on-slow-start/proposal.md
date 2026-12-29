## Why

In task TASK-244.4 a lead sent a message to its idle designer while the machine was overloaded. The worker took more than 10 seconds to show that its run had started. The send returned the error "The thread did not acknowledge its prompt within 10000ms.", but the message was still delivered and the worker did the work. The error also dropped the lead's "Worker run ended" wake-up, so the lead sat idle until the user asked whether it had stopped.

A slow start is not a failed send. The sender must not be told the send failed, and it must still be woken when the run ends.

## What Changes

- When a message to an idle worker is still being delivered after the start timeout, `send_message_to_thread` returns a non-error result with a new status `starting`. Its text says the message was delivered, the worker is slow to start, the sender must not resend it, and a "Worker run ended" notice will follow.
- The sender keeps its "Worker run ended" notice in that case, and gets it once when the worker's run ends.
- The message is delivered exactly once. Nothing resends it.
- If the delivery fails after the start timeout, the sender gets one "Worker run ended" notice with `Status: failed`, so no wake-up is left waiting for a run that never happens. The worker thread shows the error, as it does today for a late failure.
- A send that fails before the start timeout is still reported as an error, as today, and leaves no notice owed.
- `create_child_thread` uses the same start check and had the same problem. It gets the same fix: a slow first start returns `initialPrompt: starting` instead of an error, and the parent gets the notice when the run ends.
- A worker's own report to its parent now cancels the worker's "Worker run ended" notice only when the report was delivered when the call returned (status `sent` or `queued`), as before. A report still on its way when the call returns (status `waiting` or `starting`) no longer cancels the notice. The parent then gets the normal notice when the run ends, even if the report also arrives. The user accepted this rare duplicate notice, because a lost wake-up is the bug this change fixes. This modifies the requirement "A child that reports itself gets no extra notice". Its scenario "A worker that reports gets no extra notice" (a report delivered at once suppresses the notice) is kept unchanged, and the scenario "A report still on its way does not cancel the notice" is added.
- Each owed notice is tied to the request that started it, so an older request's late failure or late report can never take a newer request's notice. Notice markers saved before this change still load.
- The start timeout can be set on the orchestration host, so tests do not wait 10 real seconds.

Out of scope: the safety net for a lead that goes idle for other reasons (TASK-85), the other send-result items of TASK-271 (crashed, busy and cross-project recipients), and changes to the lead prompts.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `child-completion-notice`: adds a requirement that a slow worker start is reported as delivered and keeps the parent's notice, and a requirement that a failed delivery leaves no notice owed (a late failure ends with one `Status: failed` notice). Modifies the requirement "A child that reports itself gets no extra notice": only a report delivered when the call returns cancels the notice, and its existing scenario stays as it is.

## Impact

- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: `launchPromptDelivery`, `sendMessageToThreadToolResult`, `createChildThreadRecord`, `formatSendMessageToThreadResult`, the create_child_thread result text, and an optional start timeout on `OrchestrationOwnerHost`.
- `apps/desktop/electron/orchestration/orchestration-runtime.ts`: the `starting` value in the two status types.
- `apps/desktop/contracts/desktop-state.ts` and `apps/desktop/electron/persistence/app-store-persistence.ts`: the notice marker gains a request `id`, and a saved marker without one gets an id on load.
- `apps/desktop/tests/unit/persisted-data.spec.ts`: a load test for a saved marker without an id.
- New unit test file `apps/desktop/tests/unit/slow-worker-start.spec.ts`.
