---
id: TASK-538
title: 'Epic workflow board: waiting text can hide a blocker behind a skipped subtask'
status: To Do
assignee: []
created_date: '2026-12-29T06:39:53Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 754000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the reviewer of PR #300 (TASK-535, change epic-workflow-skipped-subtasks), which adds a Skipped status to epic workflow subtasks. A skipped subtask counts as settled for dependencies.

Problem: the board's "Waiting on <IDs>" text can under-report blockers when a dependency path crosses a skipped subtask. Example: A waits on B and C, B waits on skipped S, S waits on running C. B is unblocked, but A's text names only B, even though C independently blocks A. Scheduling is correct (A does not start early); only the displayed text is wrong. The code is in crates/pi-client-core/src/workflow_order.rs (around line 137 at PR #300 head 38991cd5c).

Related tasks: TASK-535.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A subtask's waiting text names every direct unmerged blocker not shown in its step header, also when a transitive path crosses a skipped subtask
<!-- AC:END -->
