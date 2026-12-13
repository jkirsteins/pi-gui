---
id: TASK-305.9
title: >-
  always.md rule 4 mentions the check ledger and the designer's spec edits in
  review
status: To Do
assignee: []
created_date: '2026-12-11T13:18:04Z'
updated_date: '2026-12-13T17:40:06Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: low
type: docs
ordinal: 353000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE on PR #88 (TASK-305.1), `plugins/lifecycle/prompts/always.md:12`. Rule 4 lists who may edit what and says nobody edits `.pi/task/state.json`. After PR #88, `.pi/task/checks.json` (the check ledger) is protected the same way, and the designer may edit the delta specs in review. Rule 4 says neither, so agents read an incomplete rule.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 always.md rule 4 names the check ledger as not editable
- [ ] #2 always.md rule 4 says the designer may edit the delta specs in review
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:40:06Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
