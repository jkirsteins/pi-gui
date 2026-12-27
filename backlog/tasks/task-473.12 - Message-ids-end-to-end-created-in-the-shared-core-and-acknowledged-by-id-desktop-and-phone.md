---
id: TASK-473.12
title: >-
  Message ids end to end, created in the shared core and acknowledged by id
  (desktop and phone)
status: In Progress
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-27T17:49:20Z'
labels:
  - desktop
  - remote
dependencies:
  - TASK-473.17
parent_task_id: TASK-473
priority: high
type: feature
ordinal: 649000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: no message has an id from the sender. Queued messages are matched to pi's user message by exact text (session-supervisor.ts reconcileQueuedMessagesForStartedUserMessage, plus a tail-count fallback), so templated or transformed text stays listed (TASK-349). Phone command ids are an in-memory counter and the desktop does not remove duplicates. Optimistic rows (desktop and phone) need an id to reconcile against.
Scope: the composer (desktop) and the phone core create a client id per message; it travels through IPC, the remote protocol and the driver into the transcript entry and the queue; delivery, queue removal and transcript echo are matched by id; a repeated id is ignored. Foundation for the optimistic-send slices. Principle P3 of TASK-473.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A message sent from the desktop or the phone carries one client id into the queue entry and the transcript entry
- [ ] #2 A queued message whose text pi transforms is removed from the queue when pi starts it
- [ ] #3 A second send with the same client id does not reach pi twice
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 reshape: Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done.

OpenSpec change: client-message-ids
<!-- SECTION:NOTES:END -->
