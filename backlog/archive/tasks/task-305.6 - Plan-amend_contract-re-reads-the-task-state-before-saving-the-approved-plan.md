---
id: TASK-305.6
title: Plan amend_contract re-reads the task state before saving the approved plan
status: To Do
assignee: []
created_date: '2026-12-11T13:18:04Z'
updated_date: '2026-12-13T17:39:44Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: low
type: bug
ordinal: 350000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE on PR #88 (TASK-305.1), `plugins/lifecycle/extensions/lifecycle.ts:1193`. In a Plan task, `amend_contract` shows the plan-diff card and on confirm saves `.pi/task/approved-plan.md` without reading the task state again. If the task changed while the card was open (another session moved the stage or switched the kind), the save still happens. The Spec path and `set_stage` both re-read the state and refuse. Do the same for the Plan path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A Plan amendment confirmed after the task changed is refused and saves nothing
- [ ] #2 A test changes the state while the card is open and sees the refusal
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:39:44Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
