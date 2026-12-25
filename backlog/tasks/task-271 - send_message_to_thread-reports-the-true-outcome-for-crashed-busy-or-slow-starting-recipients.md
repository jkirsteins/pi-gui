---
id: TASK-271
title: >-
  send_message_to_thread reports the true outcome for crashed, busy or
  slow-starting recipients
status: To Do
assignee: []
created_date: '2026-12-09T12:21:49Z'
updated_date: '2026-12-24T22:37:35Z'
labels:
  - desktop
  - runtime
dependencies: []
priority: medium
type: bug
ordinal: 280000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while fixing PR #61 (OpenSpec change `fix-reply-during-open-question`, review fix round 2). It predates that PR.

When a thread's runtime process is lost, `AppStore` (onProcessLost in `apps/desktop/electron/application/app-store.ts`) drops the thread's event subscription and adds it to `transcriptsToReload`. `loadedTranscriptKeys` keeps the thread. `ensureSessionReady` reopens the thread and subscribes again.

PR #61 makes the user's own composer send always call `ensureSessionReady`. A message from another agent (`send_message_to_thread` -> `submitComposerToSession` without `userSubmit`) only reaches `sendMessageToSession`, which calls `ensureSessionReady` only when the transcript is not loaded. After a crash the transcript is still loaded, so the thread is not reopened or watched again. The new process runs the turn, but main receives none of its events: no reply streams in, and a tool's question card never appears, so the turn can hang.

Fix idea: in `sendMessageToSession`, call `ensureSessionReady(sessionRef, { refreshCommands: false })` when the thread is not subscribed or is in `transcriptsToReload`, not only when its transcript is not loaded. Test: like the runtime-process.spec.ts test "the first message after a crash shows the tool's question", but deliver the message with `runOrchestrationRuntimeTool` / send_message_to_thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a thread's runtime process crashes, a send_message_to_thread message to it streams the reply into the thread
- [ ] #2 A tool question raised by that turn shows as a card
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-131: send_message_to_thread: a start timeout reports failure while the delivery still goes through
From the review of PR #22 (OpenSpec change send-message-returns-on-delivery).

launchPromptDelivery applies the 10 s CHILD_START_TIMEOUT_MS to every message sent to an idle recipient. If the recipient's send waits longer (for example, settleReloadsBeforeSend waiting on an extension reload or command), the sender gets a timeout error while the delivery continues in the background and runs later. A retry then duplicates the message.

create_child_thread has the same trade-off, but the recipients here are long-lived threads, so it matters more. Options: report "pending" instead of failing on timeout, or cancel the delivery when it times out.

Acceptance criteria of TASK-131:
- [ ] #1 When the start acknowledgement times out, the sender is not told the message failed while it is still being delivered
- [ ] #2 A test with a recipient whose send is held past the timeout checks the result and that the message is delivered exactly once

### TASK-133: send_message_to_thread cross-project: a recipient that starts running during ensureSessionReady is reported as a failure
From the review of PR #22 (OpenSpec change send-message-returns-on-delivery).

apps/desktop/electron/orchestration/app-store-orchestration.ts (cross-project branch of sendMessageToThreadToolResult): deliverBackgroundInstruction awaits ensureSessionReady before it re-reads the recipient's status. If the recipient starts running in that window (for example, a second sender delivers to the same idle recipient first), the message is queued and the submission resolves. But the prompt is not in the transcript, so launchPromptDelivery rejects with "The thread prompt submission completed without starting a run or producing a response."

The sender is told the send failed although the message is queued, and may resend it. Before PR #22 this case returned "queued". The same-project path has no await before its running check, so it is not affected. Timing-dependent; no deterministic reproduction yet.

Acceptance criteria of TASK-133:
- [ ] #1 A cross-project send to a recipient that becomes running between the idle check and delivery returns status queued, not an error
- [ ] #2 A test reproduces the race deterministically and passes

### TASK-263: Agent messages to a thread the app wrongly shows idle fail instead of queueing
Follow-up from OpenSpec change `fix-reply-during-open-question` (design.md, decision D3).

That change makes the user's own composer send fall back to the queue when pi refuses a send with the new `SESSION_BUSY` error code (the app showed the thread idle while pi was still running its turn). Messages from other agents (`send_message_to_thread`) and scheduled runs still take the idle path when the app shows the target thread idle. If pi is in fact busy, they fail with "Session is already streaming".

The same change fixes the known cause of the wrong status: a workspace sync no longer resets thread statuses to idle. So this only matters if some other path leaves the app's status stale.

Why it was left out: agent and schedule sends to an idle thread go through `launchPromptDelivery` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`, which waits for a started run or a reply. A queued message produces neither, so it would report "prompt submission completed without starting a run". A fix needs `launchPromptDelivery` and the tool result to report "queued" in that case, and `deliverBackgroundInstruction` in `apps/desktop/electron/conversation/app-store-composer.ts` to queue on `isSessionBusyError`.

Acceptance criteria of TASK-263:
- [ ] #1 send_message_to_thread to a thread that pi is running, while the app shows it idle, queues the message and reports it as queued
- [ ] #2 A scheduled run's message to such a thread is queued, not refused

The slow-start part (merged TASK-131: a start timeout reports failure while the delivery still goes through) is fixed by PR #240, OpenSpec change keep-worker-notice-on-slow-start: a slow start now returns status `starting`, is delivered once, and keeps the parent's notice. The crash, busy and cross-project items here are still open.
<!-- SECTION:NOTES:END -->
