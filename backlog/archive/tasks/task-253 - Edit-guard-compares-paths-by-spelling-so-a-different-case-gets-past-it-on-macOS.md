---
id: TASK-253
title: >-
  Edit guard compares paths by spelling, so a different case gets past it on
  macOS
status: To Do
assignee: []
created_date: '2026-12-08T18:00:56Z'
updated_date: '2026-12-13T17:15:22Z'
labels: []
dependencies: []
references:
  - plugins/lifecycle/src/guard.ts
priority: medium
type: bug
ordinal: 262000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found during the review of PR #57 (designer-triages-review-findings). On a case-insensitive disk (macOS default), `plugins/lifecycle/src/guard.ts` compares paths by spelling. Example: `editAllowed("review", ".pi/task/STATE.json", ..., "implementer")` returns true, while `.pi/task/state.json` returns false, although both name the same file. So any non-lead role can edit the protected task state file through another spelling and skip `set_stage`. `PROTECTED_FILES` and the `openspec/` prefix checks have the same problem. PR #57 fixes only `isChangeSpec` (the approved-spec lock).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The guard refuses an edit to .pi/task/STATE.json (any letter case) for every role that may not edit .pi/task/state.json
- [ ] #2 The openspec/ prefix checks treat paths that differ only in letter case the same way
- [ ] #3 A guard unit test covers a mixed-case spelling for each protected path
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-11T13:18:11Z

---

Also seen in the PR #88 review (TASK-305.1): the new protected file `.pi/task/checks.json` (check ledger) is matched case-sensitively in `plugins/lifecycle/src/guard.ts:37`, so `CHECKS.JSON` gets past the guard on macOS, the same as state.json and workers.json.

---

author: backlog trim 2026-12-13
created: 2026-12-13T17:15:22Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-237, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
