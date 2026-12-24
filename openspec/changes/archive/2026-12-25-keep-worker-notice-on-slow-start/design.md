## Context

All code named here is in `apps/desktop/electron/orchestration/app-store-orchestration.ts` unless another file is named.

Today:

- `sendMessageToThreadToolResult` sets the child's notice marker (`noticeDue`) with `expectChildNotice` before it delivers. For an idle recipient it calls `launchPromptDelivery`. In its `catch` it puts the old marker back with `setNoticeDue(store, target.child?.id, priorNoticeDue)` and returns an error result.
- `launchPromptDelivery` starts the delivery (`deliver(...)`) and a timer of `CHILD_START_TIMEOUT_MS` (10_000). When the timer fires before the run is seen, it rejects with "The thread did not acknowledge its prompt within 10000ms.". The delivery promise is not cancelled. It goes on and the run happens later.
- The notice is sent by `checkChildNotice`, which runs on every child session event (`handleChildSessionEvent`). It needs the marker. With the marker gone, no notice is sent.
- `createChildThreadRecord` (used by `create_child_thread`) also calls `launchPromptDelivery`. Its `catch` clears the marker, marks the child failed and rethrows. A slow first start has the same lost-notice problem.
- For a start held at the turn gate, `launchPromptDelivery` already returns `"waiting"` and keeps the delivery going. A late rejection after that goes to `store.setSessionError(childRef, ...)`. This change reuses that path.

## Goals / Non-Goals

**Goals:** the user's confirmed understanding: a slow start is reported as delivered, keeps the wake-up, delivers once; a real failure is still an error and leaves no wake-up pending. Also the start-timeout part of TASK-271 ("the sender is not told the message failed while it is still being delivered"). From review round 4 (user decision): a worker's report cancels its notice only when the report was delivered when the call returned, and a rare duplicate notice is accepted (see `Review fix round 4`).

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

## Review fix round 3

The reviewer raised 2 more races, both from the round-2 design. A marker id kept beside the marker (`noticeEpochs`) can disagree with the marker, and `deliverChildNotice` checked first and claimed after an `await`. The user chose a structural fix. Fix plan: `tasks.md`, section `Review fix round 3`.

### The rule

- The marker carries its own request id: `noticeDue = { id, requestedAt, runSeen, reportPending? }`. A new parent request always writes a new marker with a new id. The newest request wins.
- Every later change goes through `updateNoticeIf(child, id, update)`. It reads the current marker, and only if its id is `id` it writes `update(marker)`, in the same synchronous step. An old request can therefore only change its own marker.
- A notice is claimed only for a known id, checked right before the claim with no `await` between the check and the claim.
- A report still on its way does not clear the reporter's marker. It holds it (`reportPending`). Its outcome settles the held marker by id: delivered clears it, failed releases it and checks the notice again. No marker is ever rebuilt from a saved copy.

### Every place that touches `noticeDue`, and why it is safe

All of these are in `app-store-orchestration.ts`, except the last two items.

| Place | What it does | Why a newer request is safe |
| --- | --- | --- |
| `startNoticeRequest` (from `expectChildNotice` and `createChildThreadRecord`) | Writes a new marker with a new id | A new request is meant to replace an older one. The older one's later steps no longer match. |
| `checkChildNotice` | Sets `runSeen`, or sends the notice for `due.id` | `runSeen` goes through `updateNoticeIf(due.id)`. The send passes `due.id`. It sends nothing while `reportPending` is set. |
| `deliverChildNotice` | Decides the status (async), then claims and clears | Checks `id === noticeId` and not `reportPending` again after the `await`. The check and the clear happen in one synchronous step. |
| `sendFailedNoticeIfOwed` (late failure of a send or a brief) | Sends `failed` for the request's own id | Passes its own id to `sendChildNotice`. The claim fails if a newer request replaced it. |
| `createChildThreadRecord`: `catch` and after the launch | Clears its own marker, or sets `runSeen` | Both go through `updateNoticeIf(noticeId)`. |
| `sendMessageToThreadToolResult`: early-failure `catch` | Puts back the marker from before this send | `updateNoticeIf(noticeId, () => prior)`: only while the marker is still this send's own. |
| `sendMessageToThreadToolResult`: report settled | Delivered report: clears the reporter's marker. Report still on its way (`waiting` or `starting`): holds it. | `updateNoticeIf(reportedId)`. A late outcome that comes before the hold is handled by the same code, so no hold is left behind. |
| `onLateOutcome` for a held report | Delivered: clears. Failed: releases and checks the notice. | `updateNoticeIf(reportedId)`. A newer request or a drop changed the marker, so nothing happens. |
| `dropChildNotice` (Stop, `stop_child_thread`, archive) | Clears every marker of the thread | A user action that ends all owed notices. Later steps of old requests no longer match. |
| `reportInterruptedChildRuns` (startup) | Sends the notice for the marker it found | Passes that marker's id. |
| `toPersistedOrchestrationChildren` (save) | Saves `{ id, requestedAt, runSeen: false }` | Leaves out a held marker. As before this change, a report that was on its way when the app quit counts as delivered. |
| `app-store-persistence.ts` (load and check) | Reads the marker | `id` is optional in the saved file. A marker saved without one gets a new id on load. |

The only behaviour change outside the bugs is that a report held at the turn gate (`waiting`) also holds the reporter's marker until it is delivered, instead of clearing it at once. So a report that never arrives no longer loses the worker's notice.

No scenario is added, removed or reworded.

## Review fix round 4

The reviewer raised 3 blocking findings, all in the report hold (`reportPending`) from round 3: saving a held marker breaks, a stale hold can be put back with nothing to release it, and one flag cannot track two reports. The user chose to remove the hold instead of patching it. Fix plan: `tasks.md`, section `Review fix round 4`. This replaces the report parts of the round-3 rule. The id on the marker and the compare-and-set writes stay.

### The rule

- A marker carries its request id. A new parent request writes a new marker with a new id, and the newest request wins.
- Every change to an existing marker goes through `updateNoticeIf(child, id, update)`. It is one synchronous step: if the current marker's id is `id`, it writes `update(marker)`. An old request can only change its own marker.
- A notice is claimed only for a known id, checked right before the claim, with no `await` between the check and the claim.
- A worker's report to its parent clears the worker's marker only when the report is delivered when the call returns (status `sent` or `queued`), as before this change. A report still on its way (`waiting` or `starting`) leaves the marker alone. Nothing holds, settles or rebuilds a marker later.

### Accepted: a rare duplicate notice

If a worker's report is slow to start and then arrives, the parent gets the report and also the normal "Worker run ended" notice when the run ends. This is accepted. A lost wake-up leaves a lead idle with nobody to notice, which is the bug this change exists to fix. A duplicate costs the lead one extra short turn. Each attempt to remove the duplicate (rounds 1 to 3) added state that raced with newer requests. The main-spec requirement "A child that reports itself gets no extra notice" is modified to say so, with a new scenario (see the delta spec).

### Every place that reads or writes `noticeDue`

All are in `apps/desktop/electron/orchestration/app-store-orchestration.ts` unless another file is named.

| Place | Access | Why an overlapping newer request is safe |
| --- | --- | --- |
| `contracts/desktop-state.ts` `noticeDue` | Type: `{ id, requestedAt, runSeen }` | Not applicable. |
| `setNoticeDue` | The only low-level writer: sets or removes the marker of one child | Called only by `updateNoticeIf`, `startNoticeRequest`, `dropChildNotice` and `deliverChildNotice`, never across an `await`. |
| `updateNoticeIf` | Reads the marker, writes it only if its id matches | Compare-and-set in one synchronous step. |
| `startNoticeRequest` (from `expectChildNotice` and `createChildThreadRecord`) | Writes a new marker with a new id | A new request is meant to replace an older one. The older one's later steps no longer match its id. |
| `expectChildNotice` | Starts the request, then calls `checkChildNotice` | Same as above. Returns the new id to its caller. |
| `createChildThreadRecord`: `catch`, after the launch, and the late-failure callback | Clears its own marker, sets `runSeen`, sends `failed` | `updateNoticeIf(noticeId)`, a check of `noticeDue.id === noticeId`, and `sendFailedNoticeIfOwed(noticeId)`. |
| `sendMessageToThreadToolResult`: `reporterBefore` lookup and `reportedId` | Reads the sender's own marker as a child of the target | A read. The id is fixed before any `await`. |
| `sendMessageToThreadToolResult`: `priorNoticeDue` and the early-failure `catch` | Saves the target's marker, then puts it back if this send fails | `updateNoticeIf(noticeId, () => prior)` acts only while the marker is still this send's own. |
| `sendMessageToThreadToolResult`: report block | Clears the reporter's marker after a report delivered when the call returns | `updateNoticeIf(reportedId)`. A newer request during the delivery has a new id and stays. |
| `sendMessageToThreadToolResult`: late-failure callback | Sends `failed` for this send | `sendFailedNoticeIfOwed(noticeId)`. |
| `sendFailedNoticeIfOwed` | Starts a notice for a known id | Passes the id on, and `deliverChildNotice` checks it at the claim. |
| `handleChildSessionEvent` | Reads, to find a child that owes a notice | A read. The work happens in `checkChildNotice`. |
| `checkChildNotice` | Reads, sets `runSeen`, starts the notice for `due.id` | `updateNoticeIf(due.id)` for `runSeen`. Passes `due.id` to `sendChildNotice`. |
| `reportInterruptedChildRuns` (startup) | Reads, starts the notice for the marker it found | Passes that marker's id. Reads `requestedAt` from the record it is given. |
| `sendChildNotice` and `deliverChildNotice` | Claims and clears, after `decideStatus` (async) | Checks `id === noticeId` again after the `await`. The check and the clear are one synchronous step. |
| `dropChildNotice` (Stop, `stop_child_thread`, archive) | Clears every marker of the thread | A user action that ends all owed notices. Later steps of old requests no longer match. |
| `projectOrchestrationChildren`, `reconcileDueSupervisionLoops`, `updateChildSupervisionLoop`, `markInitialPromptDeliveryFailed`, `refreshParentOrchestrationEvidence`, the insert in `createChildThreadRecord`, `listThreadsToolResult` | Rewrite the whole child list and copy each `noticeDue` unchanged | Each one reads the current list and writes it back in the same synchronous step, so it cannot copy a stale marker. |
| `toPersistedOrchestrationChildren` (save) | Writes `{ id, requestedAt, runSeen: false }` | Copies the current marker. No field the loader rejects. |
| `app-store-persistence.ts` `validateOrchestrationChild` and `toPersistedNoticeDue` (load) | Check and read the saved marker | `id` is optional. A marker saved before this change gets a new id. |
| `application/app-store.ts` `mergeOrchestrationChildren` (startup) | Merges loaded children | Runs once at startup, before any request. |
