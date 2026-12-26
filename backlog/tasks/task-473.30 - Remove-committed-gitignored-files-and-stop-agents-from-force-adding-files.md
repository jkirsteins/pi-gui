---
id: TASK-473.30
title: Remove committed gitignored files and stop agents from force-adding files
status: In Progress
assignee: []
created_date: '2026-12-26T23:46:12Z'
updated_date: '2026-12-26T23:48:56Z'
labels:
  - lifecycle
  - bug
dependencies: []
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 696000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in TASK-473.17 (PR #270) the reviewer committed .pi-gui/bundled-plugins/lifecycle/review-log.md with `git add -f` (commits 0d025e604, 43dbc22bc, 7458031c6), although the file is gitignored and intentionally untracked on jk. The user decided on 2026-12-27 that this is fixed inside epic TASK-473.
User's decision, in their words: "You will not add any file gates specific to lifecycle. You will simply remove the gitignored files and will make sure no force adding happens."
Scope:
- Remove from git every file that is tracked although gitignored, keeping the local copies. PR #270 removes its own copy separately.
- Make sure agents never force-add: no `git add -f` / `git add --force` (or equivalent that bypasses .gitignore) by any agent role. Enforce it with a general guard on that git command, not a list of lifecycle files, and say it in the role instructions.
Not in scope: any gate or check that looks for specific lifecycle files in a pull request.
Related tasks: TASK-316, TASK-304, TASK-473.17.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 No gitignored file is tracked on jk after this change; local copies are kept
- [ ] #2 An agent's git add -f or git add --force is refused with a clear message, shown by a test
- [ ] #3 Role instructions say never to force-add files
- [ ] #4 No check or gate matches specific lifecycle file names
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: keep-lifecycle-files-out-of-prs
<!-- SECTION:NOTES:END -->
