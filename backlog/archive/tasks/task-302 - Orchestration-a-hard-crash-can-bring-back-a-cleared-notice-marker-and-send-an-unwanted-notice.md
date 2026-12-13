---
id: TASK-302
title: >-
  Orchestration: a hard crash can bring back a cleared notice marker and send an
  unwanted notice
status: To Do
assignee: []
created_date: '2026-12-10T11:33:52Z'
updated_date: '2026-12-13T17:35:29Z'
labels:
  - desktop
  - orchestration
dependencies: []
references:
  - apps/desktop/electron/orchestration/app-store-orchestration.ts
  - TASK-279
priority: low
type: bug
ordinal: 316000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #77 (TASK-279, cheap UI state persistence). Design D4 of the change schedules (250 ms debounce, 1 s max) the saves that clear a child's notice marker when the user clicks Stop (app-store-orchestration.ts about :616) and when a worker explicitly reports to its parent (about :1019). If the app hard-crashes after either action but before the timer fires, the marker is still on disk. On the next start the app can send a notice that the action meant to suppress. This is inside the approved crash-loss window, but it is visible to the user. Reasoned from the code by the reviewer, not reproduced.

Direction: save immediately after those two marker clears, like the two notice saves D4 already keeps immediate, or make notice delivery idempotent.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After Stop or an explicit worker report, a crash before the next scheduled save does not cause a notice on the next start, checked by an automated test
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:35:29Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
