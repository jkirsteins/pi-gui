---
id: TASK-357
title: >-
  Lifecycle setup undo can delete a user file saved into openspec/ while
  openspec init runs
status: To Do
assignee: []
created_date: '2026-12-12T22:27:05Z'
updated_date: '2026-12-13T17:20:12Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 415000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the final review pass of PR #116 (change lifecycle-setup-commit-hooks, which makes lifecycle setup undo itself when its commit fails). The user chose to ship PR #116 without this fix. Reproduced by the reviewer in a scratch git repo; see .pi/task/review-log.md in that task's worktree.

plugins/lifecycle/src/setup.ts snapshots openspec/ before and after `openspec init` and treats every new or changed path as written by init. A file the user saves into openspec/ during init counts as init's, so when the commit then fails (for example a pre-commit hook rejects it), the undo deletes it and reports rolledBack: true. Only happens in a project getting OpenSpec for the first time, in a roughly one-second window. A full fix may need a lock or a way to learn exactly what init wrote.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A file the user saves into openspec/ while openspec init runs survives the undo after a failed setup commit
- [ ] #2 A test reproduces the race and fails on the current code
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:20:12Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-355, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
