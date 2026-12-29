---
id: TASK-281.38
title: >-
  Core test helper relaunchWithThreads: tear down the app and start gate when
  the restored-title check fails
status: To Do
assignee: []
created_date: '2026-12-13T22:08:05Z'
updated_date: '2026-12-29T21:57:17Z'
labels:
  - desktop
  - tests
dependencies: []
parent_task_id: TASK-281
priority: low
type: bug
ordinal: 445000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #127 (TASK-281.8, select-thread-loads-outside-window-queue) as a NOTE.

In apps/desktop/tests/core/runtime-process.spec.ts (around line 1697), the restored-title assertion in the helper `relaunchWithThreads` runs before either caller's try/finally. If the assertion fails, neither caller removes the held runtime start gate or tears down the relaunched Electron app and the scripted model server. A failing run can then leave processes or the gate file behind and disturb later tests.

Fix: move the assertion inside the callers' try/finally, or make the helper clean up when its own assertion fails.

Related tasks: TASK-281.8
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the restored-title assertion in relaunchWithThreads fails, the runtime start gate is removed and the relaunched Electron app and scripted model server are closed
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-29: epic TASK-281 was closed. This is a test-reliability bug, not a performance task, so it stays open on its own. The backlog tools cannot change its parent, so it is still listed under TASK-281.

2026-12-29: closed as won't do, by the user's decision, after epic TASK-281 was closed.
<!-- SECTION:NOTES:END -->
