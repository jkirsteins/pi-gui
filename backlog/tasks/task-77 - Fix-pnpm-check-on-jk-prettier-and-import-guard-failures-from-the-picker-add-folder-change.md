---
id: TASK-77
title: >-
  Fix pnpm check on jk: prettier and import-guard failures from the
  picker-add-folder change
status: To Do
assignee: []
created_date: '2026-12-06T12:52:17Z'
labels:
  - ci
  - desktop
dependencies: []
priority: high
type: bug
ordinal: 76000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`pnpm check` fails on base branch `jk` (found while merging jk into PR #10, fix-sidebar-thread-hierarchy). Both failing files are identical on origin/jk:
1. `pnpm format:check` (prettier) flags `apps/desktop/tests/core/new-thread-project-picker.spec.ts` and `openspec/changes/archive/2026-12-06-new-thread-picker-add-folder/design.md`.
2. `pnpm test:baseline` fails a guard test that requires Electron test helpers to be imported only through `apps/desktop/tests/helpers/electron-app.ts`; `new-thread-project-picker.spec.ts` imports them another way.
Both came in with the new-thread picker "add folder" change (TASK-54). Every branch that merges jk inherits a red `pnpm check` until this is fixed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `pnpm format:check` exits 0 on jk
- [ ] #2 `pnpm test:baseline` exits 0 on jk
- [ ] #3 `pnpm check` exits 0 on jk
<!-- AC:END -->
