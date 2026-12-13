---
id: TASK-296
title: 'Project actions: keyboard users cannot reach the disabled Run button''s tooltip'
status: To Do
assignee: []
created_date: '2026-12-10T07:40:22Z'
updated_date: '2026-12-13T17:41:35Z'
labels:
  - project-actions
  - accessibility
dependencies: []
priority: low
type: enhancement
ordinal: 304000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #72 (run-button-always-visible). When a project has no scripts, the sidebar header's Run button is a native disabled button with the title `No scripts found in package.json or Makefile`. Chromium exposes the disabled state and the reason in the accessibility tree, but a disabled button is not a Tab stop, so keyboard-only users never get the tooltip. Consider `aria-disabled` with a focusable button (clicks ignored) or another visible hint. Code: `RunMenuButton` in apps/desktop/src/features/project-runs/run-menu.tsx.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A keyboard user can Tab to the Run button of a project with no scripts and get the reason it is unavailable, and activating it opens nothing
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:41:35Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
