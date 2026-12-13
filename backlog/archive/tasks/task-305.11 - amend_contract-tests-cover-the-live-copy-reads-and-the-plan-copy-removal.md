---
id: TASK-305.11
title: 'amend_contract tests: cover the live-copy reads and the plan copy removal'
status: To Do
assignee: []
created_date: '2026-12-11T13:40:57Z'
updated_date: '2026-12-13T17:40:22Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: low
type: chore
ordinal: 355000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Two review NOTEs from the second pass on PR #88 (TASK-305.1, head 59df034b). The code is correct, but no test catches a regression:
1. `plugins/lifecycle/extensions/lifecycle.ts:1218`: if `amendmentChanges` or `amendmentFiles` reads the live approved copy again instead of the snapshot, the amend test stays green, because both run before the test overwrites the copy (during the model check). Fix idea: the test also overwrites the copy during the fake `openspec validate`.
2. `plugins/lifecycle/extensions/lifecycle.ts:1562`: no test covers removing the old Plan copy before `writeState` in `set_stage`. It matters when `writeState` succeeds and saving the new plan copy fails. Fix idea: a test where the plan save fails after the state write, and no old copy is left.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Reading amendmentChanges or amendmentFiles from the live approved copy fails a test
- [ ] #2 Keeping the old Plan copy when the new save fails after the state write fails a test
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:40:22Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
