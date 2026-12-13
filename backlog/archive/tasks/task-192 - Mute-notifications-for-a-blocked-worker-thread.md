---
id: TASK-192
title: Mute notifications for a blocked worker thread
status: To Do
assignee: []
created_date: '2026-12-06T23:50:55Z'
updated_date: '2026-12-13T17:32:28Z'
labels:
  - notifications
  - lifecycle
dependencies: []
priority: low
type: bug
ordinal: 189000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE on PR #38 (TASK-82, change quiet-notifications). A thread whose brief could not be used (assignment kind "blocked", for example the role's model is unavailable or effort is too high) is never muted by the lifecycle plugin, so it can still send notifications although it is a worker. Decide whether notificationDecision in plugins/lifecycle/src/notifications.ts should mute blocked threads too, and cover it in plugins/lifecycle/test/notifications.test.ts.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:32:28Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
