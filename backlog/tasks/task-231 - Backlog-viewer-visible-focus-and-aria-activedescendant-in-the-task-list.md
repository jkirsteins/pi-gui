---
id: TASK-231
title: 'Backlog viewer: visible focus and aria-activedescendant in the task list'
status: To Do
assignee: []
created_date: '2026-12-07T16:20:01Z'
labels:
  - backlog
  - a11y
dependencies: []
priority: medium
type: bug
ordinal: 238000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #41 (backlog-viewer). The task list keeps DOM focus on the listbox but does not expose the active row through `aria-activedescendant` (apps/desktop/src/features/backlog/backlog-view.tsx around line 703), and apps/desktop/src/styles/backlog.css (around line 184) removes the focus outline. Keyboard users get no visible focus indicator, and screen readers are not told which task is active when arrow keys move the selection.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the task list has focus, the listbox's aria-activedescendant names the selected row's element id, and it follows ArrowUp and ArrowDown
- [ ] #2 A focused task list shows a visible focus indicator that uses theme variables
<!-- AC:END -->
