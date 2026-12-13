---
id: TASK-305.8
title: Monitor refusal after archiving should not point to amend_contract
status: To Do
assignee: []
created_date: '2026-12-11T13:18:04Z'
updated_date: '2026-12-13T17:39:58Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: low
type: bug
ordinal: 352000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE on PR #88 (TASK-305.1, change `review-contract-amendments`), `plugins/lifecycle/src/gates.ts:242`. After the change is archived (`openspec/changes/archive/<date>-<name>/`), the monitor gate refuses changed specs with a message telling the lead to call `amend_contract`. But `amend_contract` reads only `openspec/changes/<name>/`, so it cannot amend an archived change. The message should say what to do after archiving, for example undo the archive commit first, or amend before archiving.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After archiving, the monitor refusal for changed specs gives a step the lead can actually take
- [ ] #2 A test covers the refusal text for an archived change
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:39:58Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
