---
id: TASK-157
title: 'Push guard: skip the task''s base branch and document parsing limits'
status: To Do
assignee: []
created_date: '2026-12-06T21:23:34Z'
updated_date: '2026-12-13T17:18:53Z'
labels:
  - lifecycle
  - plugin
dependencies: []
priority: low
type: enhancement
ordinal: 155000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes on PR #28 (TASK-87, change stop-babysitter-after-merge), plugins/lifecycle/src/push-guard.ts.

1. Lines 118-122: suppose the base branch has its own finished pull request (for example a merged jk -> main PR opened from jk). Then `gh pr list --head jk --state all` returns only that merged PR, and the guard refuses the lead's push of the primary checkout after a merge. Today jk returns []. Skip the guard when the branch is the task's base branch (place.base).
2. Lines 94-95, known parsing gaps that fail open or refuse harmlessly:
- `echo git push` counts as a push.
- A `cd` inside `( ... )` leaks past the subshell.
- pushd, `bash -c "git push"` and `$VAR` paths are not followed.
Document these, and fix the subshell case if cheap.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A push of the task's base branch is never refused, even when that branch has a merged pull request of its own
- [ ] #2 A test covers the subshell cd case, or the limits are documented next to the parser
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:18:53Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-208, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
