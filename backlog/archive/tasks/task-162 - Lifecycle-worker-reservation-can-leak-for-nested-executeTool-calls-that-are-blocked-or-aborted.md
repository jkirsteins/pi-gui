---
id: TASK-162
title: >-
  Lifecycle worker reservation can leak for nested executeTool calls that are
  blocked or aborted
status: To Do
assignee: []
created_date: '2026-12-06T21:59:32Z'
updated_date: '2026-12-13T17:30:31Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/src/workers.ts
priority: low
type: bug
ordinal: 160000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #36 (change one-worker-per-role, TASK-90). The lifecycle extension reserves a worker role in memory on tool_call for create_child_thread and releases it on tool_result or tool_execution_end. A create_child_thread made through a nested ctx.executeTool call that is blocked or aborted gets no tool_execution_end on that path, so the reservation stays and blocks that role in this thread until the app restarts. Fix: release on whatever event the nested path does emit, or time out stale reservations.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:30:31Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
