---
id: TASK-261
title: >-
  Epic workflow (experimental): approve subtask specs automatically when gates
  pass
status: To Do
assignee: []
created_date: '2026-12-09T09:27:10Z'
updated_date: '2026-12-13T17:25:36Z'
labels:
  - lifecycle
  - orchestration
dependencies:
  - TASK-219
  - TASK-237
priority: low
type: spike
ordinal: 270000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: split out of TASK-219 (epic workflow) on 2026-12-09 as "level 3". The user would approve only the epic plan, and each subtask's spec would be approved by its script gate plus the independent checklist check.

Caution from the discussion: no current product auto-approves plans or specs. Gates check that scenarios are well-formed and runnable, not that they are the right ones. So this stays experimental, opt-in and off by default, and should only be tried after the batched spec approvals in TASK-219 have been used on a real epic (for example TASK-204). An agent must never be able to grant its own approval (TASK-237).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the setting off (default), subtask specs need the user's approval as in TASK-219
- [ ] #2 With the setting on, a subtask spec that passes its gate and checklist check is approved with no user action, and the board and task thread mark it auto-approved by policy
- [ ] #3 An agent cannot turn the setting on; only the user can
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:25:36Z

---

Closed in the 2026-12-13 backlog trim: speculative or nice-to-have with no current demand. Restore it when it becomes a priority.

---
<!-- COMMENTS:END -->
