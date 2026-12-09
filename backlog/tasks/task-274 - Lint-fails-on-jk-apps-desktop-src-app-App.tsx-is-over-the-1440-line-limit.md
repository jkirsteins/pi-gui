---
id: TASK-274
title: 'Lint fails on jk: apps/desktop/src/app/App.tsx is over the 1440-line limit'
status: To Do
assignee: []
created_date: '2026-12-09T17:12:18Z'
labels:
  - desktop
  - ci
dependencies: []
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 283000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found on 2026-12-09 while finishing PR #62 (track-task-pull-requests). On `origin/jk`, `pnpm lint` fails with one error: apps/desktop/src/app/App.tsx has 1441 lines against the max-lines limit of 1440. Every branch that merges `jk` inherits the failure, so lint fails on every open pull request until this is fixed. Fix by moving code out of App.tsx (do not raise the limit unless the user agrees).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm lint exits 0 on jk
- [ ] #2 The max-lines limit for App.tsx is unchanged
<!-- AC:END -->
