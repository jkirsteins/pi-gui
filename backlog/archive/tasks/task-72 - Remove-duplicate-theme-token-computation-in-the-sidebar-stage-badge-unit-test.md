---
id: TASK-72
title: Remove duplicate theme token computation in the sidebar stage badge unit test
status: To Do
assignee: []
created_date: '2026-12-06T11:28:58Z'
updated_date: '2026-12-13T17:27:05Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/5
  - apps/desktop/tests/unit/sidebar-stage-badge.spec.ts
priority: low
type: chore
ordinal: 71000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #5 (change fix-stage-badge-contrast). apps/desktop/tests/unit/sidebar-stage-badge.spec.ts:19-28 computes the theme token names twice, and `themeNames` is only used for a size > 0 assertion. Compute them once.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Theme token names are computed once in the unit test
- [ ] #2 `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sidebar-stage-badge.spec.ts` still passes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:27:05Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
