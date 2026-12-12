---
id: TASK-355
title: >-
  Lifecycle setup passes file names to git as pathspec patterns instead of
  literals
status: To Do
assignee: []
created_date: '2026-12-12T22:27:05Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 413000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the final review pass of PR #116 (change lifecycle-setup-commit-hooks, which makes lifecycle setup undo itself when its commit fails). The user chose to ship PR #116 without this fix. Reproduced by the reviewer in a scratch git repo; see .pi/task/review-log.md in that task's worktree.

plugins/lifecycle/src/setup.ts passes its exact list of changed paths to git add, git commit, git restore and git rm as pathspecs. A tracked file literally named `openspec/a*.md` also matches `openspec/abc.md`, so the undo resets the user's edits to abc.md. Fix: use GIT_LITERAL_PATHSPECS=1 or :(literal) for every git call that takes the list.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every git call in the setup that takes the changed path list treats the paths as literals
- [ ] #2 A test with a tracked file named a*.md shows an edited abc.md is left alone by the undo
<!-- AC:END -->
