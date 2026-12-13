---
id: TASK-305.7
title: Gates notice a commit pushed while scenario checks run
status: To Do
assignee: []
created_date: '2026-12-11T13:18:04Z'
updated_date: '2026-12-13T17:39:51Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: low
type: bug
ordinal: 351000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE on PR #88 (TASK-305.1), `plugins/lifecycle/src/gates.ts:245`. The monitor gate (and `buildToPr` before it) checks that the work is pushed before it runs the scenario checks. If a commit is made and pushed while the checks run, the gate passes on the earlier tree. The check ledger already refuses to record a run when the tree changes during it, but the gate result itself does not. Fix idea: read HEAD's tree before and after the checks, and refuse when it changed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The pr and monitor gates refuse when HEAD changed while their checks ran
- [ ] #2 A test commits during a slow check and sees the refusal
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:39:51Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
