---
id: TASK-274
title: 'Lint fails on jk: apps/desktop/src/app/App.tsx is over the 1440-line limit'
status: Done
assignee: []
created_date: '2026-12-09T17:12:18Z'
updated_date: '2026-12-10T05:02:32Z'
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
- [x] #1 pnpm lint exits 0 on jk
- [x] #2 The max-lines limit for App.tsx is unchanged
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Already fixed on jk, nothing to merge. Commit b4f7d1e5 ("Move schema-skew notice out of App.tsx", 2026-12-09) moved the schema-skew notice into apps/desktop/src/features/conversation/schema-skew-notice.tsx. At origin/jk f5db7c72, App.tsx is 1430 lines, the max-lines limit in eslint.config.mjs is still 1440 (last changed in ecf94945, when it was lowered from 1447), and `pnpm exec eslint . --max-warnings 0` exits 0 in the primary checkout at that commit.
<!-- SECTION:FINAL_SUMMARY:END -->
