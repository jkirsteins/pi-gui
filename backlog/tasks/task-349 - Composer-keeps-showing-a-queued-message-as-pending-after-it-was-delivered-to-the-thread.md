---
id: TASK-349
title: >-
  Composer keeps showing a queued message as pending after it was delivered to
  the thread
status: Done
assignee: []
created_date: '2026-12-12T11:39:13Z'
updated_date: '2026-12-28T17:00:52Z'
labels:
  - desktop
  - bug
  - session
  - composer
dependencies: []
references:
  - apps/desktop/src/features/conversation/queued-composer-messages.tsx
  - apps/desktop/src/features/conversation/hooks/use-session-composer.tsx
  - packages/pi-sdk-driver/src/session-supervisor.ts
  - >-
    backlog/tasks/task-299 -
    Thread-message-queue-a-queue-edit-can-drop-a-message-added-at-the-same-time.md
  - >-
    backlog/tasks/task-345 -
    Thread-keeps-showing-Working...-after-the-models-final-reply-although-the-turn-is-over.md
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 393000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user cannot trust the message queue. A message that the agent already received and acted on still showed above the composer as queued, with Steer, Edit and Delete. So it looked like the agent ignored it, and then ended the task and offered to archive the thread while a message was still waiting. A user who believes this may resend the message (duplicate work), delete it thinking it was never sent, or decline to archive a finished thread.

Seen on 2026-12-12 in pi-gui thread 01a269ea-4ebd-77af-b8f9-af26fe654a5b (worktree i-d-like-to-file-a-dc88b4, lifecycle lead, model claude-bridge/claude-opus-5-5):
- The user queued "and finally - if i've not scrolled to the bottom of a transcript ..." (with an image) while the previous turn ran.
- The session file shows the previous turn ended at 11:36:48.787Z and the queued message was delivered as a user message at 11:36:50.146Z. The agent handled it (filed TASK-348), then called set_stage done at 11:37:44Z, and the archive card appeared at 11:37:49Z.
- After all that, the composer still showed the same message in its queued-messages list with Steer / Edit / Delete (screenshot shared in the thread that filed this, not stored). The session file has exactly one user message with that text, so it was not queued twice.

Where to look: the queued-message list in the composer (apps/desktop/src/features/conversation/queued-composer-messages.tsx, use-session-composer.tsx) and the driver's queue record (packages/pi-sdk-driver/src/session-supervisor.ts, `queuedMessages`, removal when pi takes the message). Either the driver does not remove the entry when the message is delivered at a turn boundary, or the renderer does not get or apply that update.

Related: TASK-299 (a queue edit can drop a message added at the same time), TASK-233 (phantom queued copy in an archived thread, a different path), TASK-327 (queued messages after a crash), TASK-345 (thread keeps showing Working after its final reply; another stale-state symptom in the same thread).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a queued message is delivered to the thread, it leaves the composer's queued list at the same time as it appears in the transcript
- [ ] #2 A message never shows both as a user message in the transcript and as queued in the composer
- [ ] #3 Steer, Edit or Delete on a message that was already delivered does nothing harmful: no second delivery and no change to the transcript
- [ ] #4 The task archive card is not offered while the thread has a message that is truly still queued
- [ ] #5 An end-to-end test on the Electron app queues a message (with an image) during a run and checks that the queued list is empty once the next turn starts with that message
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-299: Thread message queue: a queue edit can drop a message added at the same time
Found in the second review of PR #69 (TASK-290), finding 1 of "Fix round 2 at b1568a81" in that PR's .pi/task/review-log.md. Closed there by the user and moved here.

The composer updates a thread's queued messages by replacing the whole list (`replaceQueuedMessages`). Workflow messages now always go onto the queue, also on idle threads (`deliverBackgroundInstruction(..., { alwaysQueue: true })` in apps/desktop/electron/conversation/app-store-composer.ts). If the user removes a queued message before main has seen the list that holds a new message, the user's list replaces it without the new message. Both calls report success and the message is lost.

The reviewer reproduced this with the real composer and PiSdkDriver: the driver applied [old, notice], then [], and the notice reached neither the queue nor the transcript. Without the removal, the notice arrived. Scratch evidence: /tmp/pi-pr69-review.K3h8CN/round2/queue-edit.mjs.

The same race already exists for running threads, so this is a general queue problem and not specific to workflows.

Fix direction: queue changes that add without replacing entries the other writer has not seen, or user edits and background messages that wait for each other's acknowledgement.

Acceptance criteria of TASK-299:
- [ ] #1 A message queued in the background while the user removes another queued message in the same thread is neither lost nor sent twice
- [ ] #2 A test reproduces the overlapping edit with the real composer and fails before the fix

OpenSpec change: queued-message-delivery
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #289: https://github.com/jkirsteins/pi-gui/pull/289
<!-- SECTION:FINAL_SUMMARY:END -->
