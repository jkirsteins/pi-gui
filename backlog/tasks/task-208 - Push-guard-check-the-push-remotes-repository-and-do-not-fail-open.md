---
id: TASK-208
title: 'Push guard: check the push remote''s repository and do not fail open'
status: To Do
assignee: []
created_date: '2026-12-07T11:43:34Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/src/push-guard.ts
  - plugins/lifecycle/src/turn-end-push.ts
priority: medium
type: bug
ordinal: 214000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Raised as a review note on PR #46 (TASK-88, change push-on-turn-end). `pushVerdict` in plugins/lifecycle/src/push-guard.ts asks `gh` about its default repository, not the repository of the git remote the push actually goes to. It also lets the push go ahead when `gh` fails or times out. The turn-end push reuses it, so the "never push to a branch whose pull request is merged or closed" safeguard is not reliable when the push remote differs from gh's default repo, or when gh is unavailable. Decide whether to resolve the repo from the push remote URL and whether to hold the push (and report) instead of failing open.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The merged/closed pull request check asks about the repository of the remote the push goes to
- [ ] #2 Behaviour when gh is unavailable is decided with the user and covered by a test
<!-- AC:END -->
