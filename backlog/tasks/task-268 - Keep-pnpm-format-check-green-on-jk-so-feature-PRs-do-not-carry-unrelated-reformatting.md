---
id: TASK-268
title: >-
  Keep pnpm format:check green on jk, so feature PRs do not carry unrelated
  reformatting
status: To Do
assignee: []
created_date: '2026-12-09T11:21:51Z'
labels:
  - ci
  - testing
dependencies: []
priority: low
type: chore
ordinal: 277000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #59 (TASK-219, epic workflow). `pnpm format:check` failed on jk for files no feature touched (turn-changes-card.spec.ts, Backlog viewer fixtures, archived OpenSpec design.md files). To pass the baseline, PR #59 reformatted six unrelated files in fix round 2, which added noise to its diff. Fix the formatting on jk once (or exclude files that should not be formatted, such as archived OpenSpec changes and .pi/task/), and keep it green in CI, so later PRs only change their own files.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm format:check exits 0 on a clean checkout of jk
- [ ] #2 Archived OpenSpec changes and .pi/task/ files either pass the check or are excluded from it on purpose
<!-- AC:END -->
