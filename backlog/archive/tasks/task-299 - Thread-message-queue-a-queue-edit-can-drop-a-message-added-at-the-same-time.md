---
id: TASK-299
title: 'Thread message queue: a queue edit can drop a message added at the same time'
status: To Do
assignee: []
created_date: '2026-12-10T07:58:29Z'
updated_date: '2026-12-13T17:20:54Z'
labels:
  - desktop
  - orchestration
dependencies: []
references:
  - apps/desktop/electron/conversation/app-store-composer.ts
  - https://github.com/jkirsteins/pi-gui/pull/69
priority: medium
type: bug
ordinal: 307000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the second review of PR #69 (TASK-290), finding 1 of "Fix round 2 at b1568a81" in that PR's .pi/task/review-log.md. Closed there by the user and moved here.

The composer updates a thread's queued messages by replacing the whole list (`replaceQueuedMessages`). Workflow messages now always go onto the queue, also on idle threads (`deliverBackgroundInstruction(..., { alwaysQueue: true })` in apps/desktop/electron/conversation/app-store-composer.ts). If the user removes a queued message before main has seen the list that holds a new message, the user's list replaces it without the new message. Both calls report success and the message is lost.

The reviewer reproduced this with the real composer and PiSdkDriver: the driver applied [old, notice], then [], and the notice reached neither the queue nor the transcript. Without the removal, the notice arrived. Scratch evidence: /tmp/pi-pr69-review.K3h8CN/round2/queue-edit.mjs.

The same race already exists for running threads, so this is a general queue problem and not specific to workflows.

Fix direction: queue changes that add without replacing entries the other writer has not seen, or user edits and background messages that wait for each other's acknowledgement.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A message queued in the background while the user removes another queued message in the same thread is neither lost nor sent twice
- [ ] #2 A test reproduces the overlapping edit with the real composer and fails before the fix
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:20:54Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-349, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
