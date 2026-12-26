---
id: TASK-473.30
title: >-
  Lifecycle-only files never reach a pull request: the reviewer must not commit
  the review log, and the gate refuses a PR that contains it
status: In Progress
assignee: []
created_date: '2026-12-26T23:46:12Z'
updated_date: '2026-12-26T23:48:05Z'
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
Why: in TASK-473.17 (PR #270) the reviewer committed .pi-gui/bundled-plugins/lifecycle/review-log.md with `git add -f`, in commits 0d025e604, 43dbc22bc and 7458031c6. That file is intentionally not tracked on jk. If #270 had merged, the review log would have landed on jk. The same leak was fixed once before (TASK-316 "Task review logs ship in product pull requests", TASK-304 "Untrack review-log.md"), so the protection is missing or too weak. The user decided on 2026-12-27 that this is fixed inside epic TASK-473, because it happened in this epic. PR #270 removes its own copy separately.
Scope:
- Every lifecycle-only file (the review log, state.json, task folders and any other file the lifecycle keeps local) is refused by the PR, review and monitor gates when it appears in the pull request's diff against its base. The gate output names the file and how to remove it (`git rm --cached`).
- The reviewer's (and every worker's) role instructions say never to commit or force-add these files, and to record findings only in the local file.
- A push-time or commit-time guard refuses `git add -f` or a commit of these files where the lifecycle already guards pushes.
Not in scope: changing how the review log works.
Related tasks: TASK-316, TASK-304, TASK-473.17.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The PR, review and monitor gates fail when the pull request's diff contains the review log or another lifecycle-only file, and name the file
- [ ] #2 A test commits the review log with git add -f on a scratch branch and the gate check fails; without it the gate passes
- [ ] #3 The reviewer's role instructions forbid committing or force-adding lifecycle-only files
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: keep-lifecycle-files-out-of-prs
<!-- SECTION:NOTES:END -->
