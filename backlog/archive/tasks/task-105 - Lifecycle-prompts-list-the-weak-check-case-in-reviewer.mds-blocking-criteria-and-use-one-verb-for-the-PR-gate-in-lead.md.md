---
id: TASK-105
title: >-
  Lifecycle prompts: list the weak-check case in reviewer.md's blocking criteria
  and use one verb for the PR gate in lead.md
status: To Do
assignee: []
created_date: '2026-12-06T15:52:13Z'
updated_date: '2026-12-13T17:28:07Z'
labels:
  - lifecycle
  - plugin
dependencies: []
parent_task_id: TASK-305
priority: medium
type: docs
ordinal: 105000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: review notes on PR #12 (change drop-verifier-role, 2026-12-06).

1. plugins/lifecycle/prompts/reviewer.md line 8 says a finding is BLOCKING "only if one of these is true", but its list does not include the new case from line 9 (a scenario's check cannot fail or tests something weaker). The two lines conflict, and a reviewer could read the weak-check case as a NOTE. lead.md's Review section already got the clause ("or its check does not prove it"); reviewer.md's list did not.
2. lead.md says the PR gate "runs" the checks in the Build section and "re-runs" them in the PR section. Use one verb.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 reviewer.md's list of BLOCKING conditions includes a scenario whose check cannot fail or tests something weaker than the scenario
- [ ] #2 lead.md uses the same verb for what the PR gate does with the checks in every section
- [ ] #3 A test in plugins/lifecycle/test/prompts.test.ts fails when the weak-check case is removed from reviewer.md's BLOCKING list
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:28:07Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
