---
id: TASK-169
title: set_stage close on an already-closed task should not ask again
status: To Do
assignee: []
created_date: '2026-12-06T22:10:43Z'
updated_date: '2026-12-13T17:31:19Z'
labels:
  - lifecycle
dependencies: []
priority: low
type: enhancement
ordinal: 167000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #37 (OpenSpec change close-task-without-merging). Calling set_stage with stage "done" and outcome "closed" on a task that is already done with outcome closed shows the "Close without merging" confirm card again. It should report that the task is already closed and not ask the user.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Closing an already-closed task returns a reply saying it is already closed, shows no card, and leaves the state unchanged
- [ ] #2 A test in plugins/lifecycle/test/lifecycle-close.test.ts covers it
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:31:19Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
