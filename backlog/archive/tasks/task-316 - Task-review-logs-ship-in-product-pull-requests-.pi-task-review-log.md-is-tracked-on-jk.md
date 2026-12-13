---
id: TASK-316
title: >-
  Task review logs ship in product pull requests (.pi/task/review-log.md is
  tracked on jk)
status: Done
assignee: []
created_date: '2026-12-10T23:04:46Z'
updated_date: '2026-12-13T17:14:31Z'
labels:
  - lifecycle
  - tooling
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/79
  - TASK-257
priority: low
type: chore
ordinal: 337000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found as a review NOTE on PR #79 (TASK-257), fix round 1 at 9947e3c8.

`.pi/task/` is in .gitignore, but `.pi/task/review-log.md` is tracked on `jk`: earlier tasks force-added it. The lifecycle's pr gate refuses a worktree with uncommitted changes. So each task's reviewer edits to that file must be committed (`git add -f`) and merged into the product diff. Every task PR then carries task bookkeeping that is not part of its approved change, and the logs of tasks running in parallel conflict on merges from jk (seen in TASK-257's merge of jk).

Direction: untrack `.pi/task/review-log.md` on jk (git rm --cached) so it stays local, or keep review logs out of the worktree. Check that the lifecycle gates still find the log where they read it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A task's review log edits leave `git status` clean and do not appear in its pull request diff
- [ ] #2 The lifecycle review and pr gates still read the task's review log
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Done: the review log is untracked since OpenSpec change untrack-junk-files (PR #122).
<!-- SECTION:NOTES:END -->
