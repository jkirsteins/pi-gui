---
id: TASK-304
title: Untrack .pi/task/review-log.md from the repository
status: To Do
assignee: []
created_date: '2026-12-10T11:46:40Z'
updated_date: '2026-12-13T16:57:25Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: medium
type: bug
ordinal: 318000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`.pi/task/review-log.md` is tracked on `jk`, although the lifecycle treats `.pi/task/` as task-local (it writes `.pi/task/` to `.git/info/exclude`). Because it is tracked:

- Every task's reviewer writes to it, and the pr and monitor gates (`pushedState`, `git status --porcelain`) refuse a dirty worktree. So implementers commit the log, and it ends up in pull requests (PR #76 review, round 2, finding 2).
- Logs merged into `jk` ship to every new task worktree. A fresh worktree then starts with another task's log. Open findings in it block the monitor gate (`reviewClear`). A log with every finding closed lets the gate pass before this task's own review is recorded ("No review log" is never reported).
- Parallel tasks conflict on the same file.

Fix idea: remove the file from git (`git rm --cached`), add `.pi/task/` to the root `.gitignore`, and check that no gate or prompt needs the log to be committed. Do it in its own pull request. In-flight task branches that changed the log will get a modify/delete conflict when they merge `jk`; resolve it with `git rm --cached` and keep the local file. Related: the "Untrack junk files" thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `git ls-files .pi/task` prints nothing on jk
- [ ] #2 The root .gitignore ignores .pi/task/
- [ ] #3 A new task worktree has no review log until its own reviewer writes one
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-13T16:57:25Z

---

Duplicate of TASK-161 (done in PR #122: .pi/task/review-log.md untracked, lifecycle task folder moved and kept out of git).

---
<!-- COMMENTS:END -->
