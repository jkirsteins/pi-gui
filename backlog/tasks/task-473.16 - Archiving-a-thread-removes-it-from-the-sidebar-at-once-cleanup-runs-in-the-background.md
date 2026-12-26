---
id: TASK-473.16
title: >-
  Archiving a thread removes it from the sidebar at once; cleanup runs in the
  background
status: To Do
assignee: []
created_date: '2026-12-26T03:12:06Z'
labels:
  - desktop
  - ux
  - sidebar
dependencies: []
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 665000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user archived a thread that had removed 12 worktrees. Instead of leaving the sidebar at once, the row showed as active again while the archive ran. This breaks TASK-473 principles P1 (acknowledge within 100 ms) and P2 (optimistic, reconcile later). Reported in the "Archive Thread UX Bug" thread. Related tasks: TASK-110 (archive lands on the wrong thread), TASK-128 (archiving a thread family stops running threads), TASK-444 (worktree cleanup tests should click the sidebar Archive action).
Scope: on Archive, the renderer hides the row at once, before main answers. Stopping the run and removing the worktree run in the background. If the archive fails, the row comes back with a visible error and Retry. Not in scope: changing what archiving does.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With main slowed by 2 s, an archived thread leaves the sidebar within 150 ms and does not come back while the archive finishes
- [ ] #2 A failed archive brings the row back with a visible error and Retry
<!-- AC:END -->
