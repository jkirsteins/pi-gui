---
id: TASK-151
title: After a setup, threads in older worktrees lose the lifecycle-off marker
status: To Do
assignee: []
created_date: '2026-12-06T21:07:57Z'
labels:
  - lifecycle
  - plugin
dependencies: []
priority: medium
type: bug
ordinal: 149000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR 29 (TASK-115). lifecycle.ts lines 167 and 336: noOpenSpec becomes false once the primary checkout has OpenSpec. After a setup, threads in older worktrees (a thread that declined, or the accepting thread whose worktree had its own work) still run without the lifecycle. On later runs and after a restart they lose the 'Lifecycle off' marker and the no-lifecycle prompt: the silent state TASK-115 is about (overlaps TASK-146). The 'starts with the next thread' status (line 341) is also not restored after a restart. Also lines 608-612: after a successful lifecycle_setup, place is not located again, so that thread keeps the 'no OpenSpec in this project' status and a prompt telling it to call lifecycle_setup.
<!-- SECTION:DESCRIPTION:END -->
