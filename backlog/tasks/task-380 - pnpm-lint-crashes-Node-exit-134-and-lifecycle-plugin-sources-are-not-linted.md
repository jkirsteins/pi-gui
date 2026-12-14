---
id: TASK-380
title: pnpm lint crashes Node (exit 134) and lifecycle plugin sources are not linted
status: To Do
assignee: []
created_date: '2026-12-14T14:53:27Z'
labels:
  - ci
  - lint
dependencies: []
priority: medium
type: chore
ordinal: 461000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #139 (TASK-305.13). `pnpm lint` (whole repo) aborts with a Node crash, exit 134, in the local environment, so the implementer ran ESLint per changed file. ESLint.isPathIgnored() returns true for plugins/lifecycle/src/* (for example design-changes.ts), so lifecycle plugin sources get no lint at all. `gh pr checks 139` showed no CI checks on the PR. Nothing shows the PR caused the crash. Find the cause of the crash, make `pnpm lint` run to completion, and decide whether plugins/lifecycle should be linted.

Related tasks: TASK-305.13, TASK-35 (CI on the fork)
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `pnpm lint` runs to completion without a Node crash on a clean checkout of jk
<!-- AC:END -->
