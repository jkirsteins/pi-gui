---
id: TASK-473.6
title: >-
  Desktop: Enter is never ignored; the next message queues at once while a send
  is pending
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-24T10:08:53Z'
labels:
  - desktop
  - composer
dependencies:
  - TASK-473.7
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 643000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the other cause of "the message stays in the input box". use-session-composer.tsx returns early on Enter while a send is pending, with no message. On an idle thread pending lasts until the status is running (which can include opening the session); on a running thread it lasts until main answers the queue write, attachment save and a full refreshState (app-store-composer.ts).
Scope: the pending state ends when main accepts the message (queued or turn started), and a second Enter while the first is still pending leaves the box at once and shows as queued or sending. Builds on the optimistic row slice.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With main held, a second message sent while the first is pending leaves the composer within 150 ms and shows as queued or sending
- [ ] #2 Both messages reach pi in order, once each
<!-- AC:END -->
