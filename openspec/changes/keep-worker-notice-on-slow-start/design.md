## Context

All code named here is in `apps/desktop/electron/orchestration/app-store-orchestration.ts` unless another file is named.

Today:

- `sendMessageToThreadToolResult` sets the child's notice marker (`noticeDue`) with `expectChildNotice` before it delivers. For an idle recipient it calls `launchPromptDelivery`. In its `catch` it puts the old marker back with `setNoticeDue(store, target.child?.id, priorNoticeDue)` and returns an error result.
- `launchPromptDelivery` starts the delivery (`deliver(...)`) and a timer of `CHILD_START_TIMEOUT_MS` (10_000). When the timer fires before the run is seen, it rejects with "The thread did not acknowledge its prompt within 10000ms.". The delivery promise is not cancelled. It goes on and the run happens later.
- The notice is sent by `checkChildNotice`, which runs on every child session event (`handleChildSessionEvent`). It needs the marker. With the marker gone, no notice is sent.
- `createChildThreadRecord` (used by `create_child_thread`) also calls `launchPromptDelivery`. Its `catch` clears the marker, marks the child failed and rethrows. A slow first start has the same lost-notice problem.
- For a start held at the turn gate, `launchPromptDelivery` already returns `"waiting"` and keeps the delivery going. A late rejection after that goes to `store.setSessionError(childRef, ...)`. This change reuses that path.

## Goals / Non-Goals

**Goals:** the user's confirmed understanding: a slow start is reported as delivered, keeps the wake-up, delivers once; a real failure is still an error and leaves no wake-up pending. Also the start-timeout part of TASK-271 ("the sender is not told the message failed while it is still being delivered").

**Non-Goals:**

- The stalled-lead safety net (TASK-85).
- The other TASK-271 items: crashed, busy and cross-project recipients.
- Lead prompt changes.
- A delivery that ends after the timeout without ever starting a run and without an error. See Decision 5.

## Decisions

### 1. A timeout while the delivery is still in progress returns `starting`

In `launchPromptDelivery`, when the timer fires:

- If the delivery has already ended (`submissionEnded`): keep today's result. `"running"` when the prompt is shown, otherwise the existing error.
- If the delivery is still in progress: resolve with the new status `"starting"`, not an error.

The return type becomes `CreatedChildThreadResult["deliveryStatus"]`, which gains `"starting"`. In `orchestration-runtime.ts`, `CreateChildThreadToolDetails.deliveryStatus` and `SendMessageToThreadToolDetails.status` gain `"starting"`.

Rejected: cancelling the delivery on timeout. The driver call cannot be taken back safely once the prompt may have reached pi, and cancelling would turn a slow start into a lost message.

Rejected: a longer timeout. It only moves the problem to a heavier load.

### 2. The marker stays; the normal notice path wakes the parent

`sendMessageToThreadToolResult` keeps the marker on `"starting"`, as it does on `"running"` and `"waiting"`. `checkChildNotice` marks the run seen when the child runs and sends the notice when it is idle again. The spike below shows this works with no change to the notice code.

In `createChildThreadRecord`, after a successful launch, the code today sets `runSeen: true` and calls `checkChildNotice`. For `"starting"` this would send a notice at once, because the child is still idle. So for `"starting"` it leaves `runSeen: false` and only calls `checkChildNotice`. The run then marks itself seen when it starts.

### 3. A late failure sends one notice with `Status: failed`

When the delivery rejects after `launchPromptDelivery` has returned `"waiting"` or `"starting"`, `launchPromptDelivery` already calls `store.setSessionError(childRef, message)`. It now also finds the child record whose child session is `childRef` and that still owes a notice, and sends that notice with status `failed` (`sendChildNotice(store, child.id, () => Promise.resolve("failed"))`). This lives in `launchPromptDelivery`, so both tools share it, and the `"waiting"` path gains the same guarantee.

The failed notice wakes the parent, says the run failed, and clears the marker. So no wake-up stays pending. The worker thread shows the error through `setSessionError`.

Rejected: clearing the marker silently. The parent would not learn of the failure and would sit idle, which is the bug this change fixes.

### 4. The result text tells an agent not to resend

`formatSendMessageToThreadResult` for `starting`:

`Delivered message to thread <id>. The thread is slow to start its run. Do not send the message again.` Then, only when the target is a child of the sender (it owes a notice): ` A [Worker run ended] notice comes when its run ends; do not wait for it in this turn.`

`formatCreateChildThreadResult` for `starting` adds the line `initialPrompt: starting` and the note `The child thread is slow to start its run. Its brief was delivered; do not create it again. A [Worker run ended] notice comes when its run ends; do not wait for it in this turn.`

### 5. Left open: a late delivery that ends with no run and no error

If, after `"starting"`, the delivery resolves without ever starting a run, the marker stays with `runSeen: false`. Today the same delivery before the timeout gives the error "completed without starting a run". This case was not seen in the incident and nobody asked for it. Run events can also reach main after the delivery resolves, so a check at that moment could report a run that did start as failed. It is left out and accepted as a risk.

### 6. The start timeout is set on the host for tests

`OrchestrationOwnerHost` gets an optional field `readonly childStartTimeoutMs?: number`. `launchPromptDelivery` uses `store.childStartTimeoutMs ?? CHILD_START_TIMEOUT_MS`. The app store does not set it. The unit test fake host sets it to a small value and holds the delivery on a promise that only the test releases. So the timeout always fires first, and the test does not depend on how fast the machine is (TASK-240 forbids timing-based tests).

## Spikes

All spikes ran in a throwaway copy of this worktree at `/tmp/spike-notice-start` (made with `git archive HEAD`, with `node_modules` linked from the primary checkout), with the unit test runner `playwright test -c apps/desktop/playwright.config.ts`. The fake host follows `apps/desktop/tests/unit/start-thread-delivery.spec.ts`: it builds `createOrchestrationOwner` over plain objects, with one child record, and forwards session events to `owner.handleChildSessionEvent`.

1. **Root cause, unchanged code.** The worker's `deliverBackgroundInstruction` waits on a held promise. After the real 10 s timeout the result was `{"error":"The thread did not acknowledge its prompt within 10000ms."}` and the child's `noticeDue` was `undefined`. After release the worker ran once (1 delivery) and ended idle with a reply. The parent got 0 deliveries: no notice. This confirms the incident.
2. **Fix sketch, late success.** With the timeout read from the host (50 ms), a timeout while the delivery is in progress resolving `starting`, and the marker kept: the result had no error, `noticeDue` was still set, the worker got 1 delivery, and the parent got 1 notice with `Status: completed`. The marker was cleared after.
3. **Fix sketch, late failure.** Same, but the held delivery then threw "session load failed", and the late-failure path sent a notice with status `failed`: the result had no error, the parent got 1 notice with `Status: failed`, and the marker was cleared.

## Review bar

The scenario checks are unit tests over a fake orchestration host. They prove:

- what `send_message_to_thread` and `create_child_thread` return after a slow start (no error, status `starting`, the "do not resend" text);
- that the worker gets the message once;
- that the parent gets exactly one notice, with the right status, after a slow start that ends in a run or in a late failure;
- that a failure before the timeout is still an error and owes no notice.

They leave out, as accepted risks:

- the real Electron app, the real driver and a real overloaded machine (the fake host stands in for the driver's events);
- the late-failure path of `create_child_thread` and of the turn-gate `"waiting"` result, which share the code the send scenario checks;
- the case in Decision 5;
- the exact result wording beyond the checked phrases.

## Risks / Trade-offs

- [An agent ignores the text and resends] -> The text says not to, in plain words. The worker would then get the message twice, as it can today after the error.
- [The fake host drifts from the real store] -> It uses the same host interface as the existing unit tests, so a type change breaks the test build.

## Review fix round 1

The reviewer raised 5 blocking findings. All 5 are accepted. The fix plan is in `tasks.md`, section `Review fix round 1`. These design points change:

- Decision 3 changes: the late-failure notice is no longer found by the recipient's session. Each caller passes `launchPromptDelivery` an `onLateFailure` callback. The callback sends the `failed` notice only while the child still holds the marker of the request that failed (same `requestedAt`). A newer request keeps its own marker and gets its own notice.
- A child's report to its parent that fails after a slow start puts back the child's marker that the report cleared, so the parent still gets the child's normal notice.
- A `starting` send result counts as a final tool result, so main does not deliver it again when the tool call finishes.
- Decision 5 narrows: `create_child_thread` now treats an error that `submitComposerToSession` records on the new session as a failed delivery. The open case is only a late delivery of `send_message_to_thread` that ends with no run and no error.
- The `create_child_thread` check now also covers the "do not create it again" warning, as the review bar says.

No scenario is added, removed or reworded.

## Review fix round 2

The reviewer raised 2 blocking findings. Both are accepted. The fix plan is in `tasks.md`, section `Review fix round 2`.

Both findings show that the notice marker had no identity. Two requests can share `requestedAt`, and an empty marker does not show whether a newer request came and went. Round 2 gives each request an id in memory: `noticeEpochs` maps a child to a new id each time a parent request starts or its notice is dropped. A late failure may act only while the child's id is the one it saw. This covers the failed notice of a send or a brief, and the restore of a marker that a failed report cleared. The id is not saved: late-failure callbacks do not survive a restart either, so the saved format stays the same.

No scenario is added, removed or reworded.
