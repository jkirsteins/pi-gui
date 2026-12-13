---
id: TASK-334
title: 'Fix lint: apps/desktop/src/app/App.tsx exceeds max-lines on jk'
status: Done
assignee: []
created_date: '2026-12-11T16:28:02Z'
updated_date: '2026-12-13T17:14:38Z'
labels: []
dependencies: []
references:
  - apps/desktop/src/app/App.tsx
priority: medium
type: chore
ordinal: 364000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`pnpm lint` fails on the `jk` branch itself. The ESLint max-lines rule caps files at 1440 lines, and `apps/desktop/src/app/App.tsx` is 1442 lines on `jk` (checked 2026-12-11).

Found by the PR babysitter on PR #92 (Close backlog task at done), after it merged `origin/jk` into that branch. PR #92 changes nothing under `apps/`, so the failure comes from `jk`. It was left out of #92 as out of scope.

Fix: bring `App.tsx` under the limit by moving a self-contained part into its own module (do not just raise the limit), then confirm `pnpm lint` exits 0.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `pnpm lint` exits 0 on the branch with the fix
- [ ] #2 `apps/desktop/src/app/App.tsx` is at most 1440 lines without raising the max-lines limit
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Done: apps/desktop/src/app/App.tsx is 1383 lines on jk, under the 1440 max-lines cap (checked 2026-12-13).
<!-- SECTION:NOTES:END -->
