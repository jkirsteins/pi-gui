---
id: TASK-186
title: >-
  Make extensions.spec openPiGuiTools/openExtensionsList wait before checking
  list visibility
status: To Do
assignee: []
created_date: '2026-12-06T23:21:16Z'
updated_date: '2026-12-13T17:32:14Z'
labels:
  - desktop
  - tests
  - flaky
dependencies: []
priority: low
type: chore
ordinal: 184000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #42 (simplify-sidebar-nav). In apps/desktop/tests/core/extensions.spec.ts, the helpers openPiGuiTools and openExtensionsList now call list.isVisible() without waiting first. After an app restart the restored Extensions view may not be rendered yet, so the helper reopens it through the command palette. That is harmless today but could become flaky. Wait for the restored surface (or settle the view) before deciding whether to open it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 openPiGuiTools and openExtensionsList wait for the restored view to settle before checking whether the extensions list is visible
- [ ] #2 extensions.spec.ts passes when run on its own several times in a row
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:32:14Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
