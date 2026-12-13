---
id: TASK-151
title: After a setup, threads in older worktrees lose the lifecycle-off marker
status: To Do
assignee: []
created_date: '2026-12-06T21:07:57Z'
updated_date: '2026-12-13T17:19:40Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - >-
    backlog/tasks/task-343 -
    Lifecycle-off-status-line-offers-a-Set-up-action-in-any-thread-not-only-before-the-first-run.md
priority: medium
type: bug
ordinal: 149000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR 29 (TASK-115). lifecycle.ts lines 167 and 336: noOpenSpec becomes false once the primary checkout has OpenSpec. After a setup, threads in older worktrees (a thread that declined, or the accepting thread whose worktree had its own work) still run without the lifecycle. On later runs and after a restart they lose the 'Lifecycle off' marker and the no-lifecycle prompt: the silent state TASK-115 is about (overlaps TASK-146). The 'starts with the next thread' status (line 341) is also not restored after a restart. Also lines 608-612: after a successful lifecycle_setup, place is not located again, so that thread keeps the 'no OpenSpec in this project' status and a prompt telling it to call lifecycle_setup.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: TASK-343 (High) adds a Set up action to the "Lifecycle off" status line in any thread. Both tasks change when that marker shows; do them together or check the other's behavior when doing one.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:19:40Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-343, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
