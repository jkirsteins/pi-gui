---
id: TASK-305.10
title: pushedState counts untracked files even when git hides them
status: To Do
assignee: []
created_date: '2026-12-11T13:30:57Z'
updated_date: '2026-12-13T17:40:14Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: low
type: bug
ordinal: 354000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the designer during review fix round 1 of PR #88 (TASK-305.1). `pushedState()` in `plugins/lifecycle/src/gates.ts` checks for uncommitted work with plain `git status --porcelain`. In a repository with `status.showUntrackedFiles=no`, untracked files are hidden, so a worktree with untracked work passes the gates into pr, review and monitor, which breaks the always-push rule. PR #88 fixes the same problem in the new check ledger with `--untracked-files=all`. Fix: use `git status --porcelain --untracked-files=all` in `pushedState()` too.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pushedState reports an untracked file when the repository sets status.showUntrackedFiles=no
- [ ] #2 A test in gates.test.ts sets that option and sees the failure
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:40:14Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
