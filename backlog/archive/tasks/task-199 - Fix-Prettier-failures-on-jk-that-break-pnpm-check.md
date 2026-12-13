---
id: TASK-199
title: Fix Prettier failures on jk that break pnpm check
status: To Do
assignee: []
created_date: '2026-12-07T00:03:12Z'
updated_date: '2026-12-13T17:18:28Z'
labels:
  - ci
  - tooling
dependencies: []
priority: medium
type: bug
ordinal: 196000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`pnpm check` fails on a clean origin/jk because Prettier flags 6 files: apps/desktop/src/features/threads/stage-title.ts, apps/desktop/tests/core/sidebar-stage-badge.spec.ts, apps/desktop/tests/helpers/electron-app.ts, openspec/changes/archive/2026-12-06-close-task-without-merging/design.md, plugins/lifecycle/extensions/lifecycle.ts, plugins/lifecycle/src/gates.ts. Found by the PR #38 (TASK-82) babysitter after merging jk; confirmed on a detached origin/jk worktree with `prettier --check`. Every PR that merges jk inherits the failure. Fix by running Prettier --write on these files on jk.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm check exits 0 on jk
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:18:28Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-268, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
