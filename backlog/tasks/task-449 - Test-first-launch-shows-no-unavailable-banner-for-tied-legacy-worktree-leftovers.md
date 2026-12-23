---
id: TASK-449
title: >-
  Test: first launch shows no "unavailable" banner for tied legacy worktree
  leftovers
status: To Do
assignee: []
created_date: '2026-12-21T20:54:26Z'
labels: []
dependencies: []
priority: low
type: chore
ordinal: 596000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #201 (change single-worktree-removal-path). At startup pi-gui ties legacy leftover worktree entries (folder gone, under <userData>/worktrees) to their project, then the startup availability check skips tied entries, so the red "unavailable folders" banner does not list them. The reviewer verified the order (app-store.ts awaits the tying pass before the availability loop) and a scratch run showed the banner names only unmatched folders on the first launch, but the checked-in legacy scenario in apps/desktop/tests/core/worktree-cleanup.spec.ts ("saved entries of worktrees removed before this change move under their project") does not assert the banner. Add that assertion so a regression in ordering brings back the banner of old worktree folders the user saw.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The legacy leftover core test asserts on the first launch that the unavailable-folder banner names no tied leftover and still names an unmatched one
<!-- AC:END -->
