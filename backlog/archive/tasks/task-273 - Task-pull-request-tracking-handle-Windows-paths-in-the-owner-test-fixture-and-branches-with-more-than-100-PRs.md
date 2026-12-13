---
id: TASK-273
title: >-
  Task pull request tracking: handle Windows paths in the owner test fixture and
  branches with more than 100 PRs
status: To Do
assignee: []
created_date: '2026-12-09T15:10:41Z'
updated_date: '2026-12-13T17:35:03Z'
labels:
  - desktop
  - lifecycle
dependencies: []
priority: low
type: chore
ordinal: 282000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Two review notes from PR #62 (OpenSpec change `track-task-pull-requests`, the store in apps/desktop/electron/pull-requests/pull-request-owner.ts that tracks each lifecycle task's pull requests). Neither blocks that PR.

1. apps/desktop/tests/unit/pull-request-owner.spec.ts (around line 117): the worktree fixture derives a branch name with `tree.split("/")`. On Windows paths this gives an invalid branch name such as `pi/C:\Temp\primary\plain` (`git check-ref-format --branch` rejects it). Use path-aware splitting so the test runs on Windows.

2. pull-request-owner.ts (around line 243): the branch lookup runs `gh pr list --head <branch> --state all --limit 100`, as the approved design says. A full page of 100 is treated as complete, so a very long-lived branch with more than 100 PRs would get an incomplete list. Very unlikely in practice; either detect a full page and treat it as incomplete, or raise the limit.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The pull-request-owner unit fixture builds a valid branch name from a Windows path
- [ ] #2 A branch lookup that returns a full page is not reported as a complete list
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:35:03Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
