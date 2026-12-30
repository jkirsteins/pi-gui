---
id: TASK-433
title: >-
  switch_worker_model's refusal when the lifecycle is not active ends with
  "Nothing changed." like the others
status: To Do
assignee: []
created_date: '2026-12-16T23:52:59Z'
labels:
  - lifecycle
dependencies: []
priority: low
type: chore
ordinal: 549000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #175 (TASK-409, lead-switches-worker-models). The design says every refusal of the `switch_worker_model` tool ends with "Nothing changed.", so the lead can tell for sure that nothing was written. The refusal for a folder where the lifecycle is not active ("The task lifecycle is not active in this folder.") leaves it out. No approved scenario covers this case. The call still refuses without a card or a write, so this only makes the text consistent.

Related tasks: TASK-409.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Calling switch_worker_model where the lifecycle is not active returns a refusal that ends with "Nothing changed."
- [ ] #2 A test covers that refusal text
<!-- AC:END -->
