---
id: TASK-92
title: >-
  Sidebar: move thread reveal state out of Sidebar so hiding the sidebar does
  not re-expand parents
status: To Do
assignee: []
created_date: '2026-12-06T15:19:22Z'
updated_date: '2026-12-13T17:27:53Z'
labels:
  - sidebar
  - desktop
dependencies: []
priority: low
type: bug
ordinal: 95000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #10 (fix-sidebar-thread-hierarchy).
1. `revealedPathRef` (apps/desktop/src/features/threads/sidebar.tsx, around line 272) lives in `Sidebar`, while the expanded-parent set lives in App. Hiding and showing the sidebar (Cmd-B) remounts `Sidebar`, resets the ref, and the reveal effect re-expands a parent the user had collapsed when one of its children is selected. Reproduced by the reviewer.
2. `useExpandedThreads` (sidebar.tsx, around lines 119-131) is a one-line `useState` wrapper passed down as a tuple prop. Simplify it, ideally together with moving the reveal bookkeeping next to the expanded set.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A core test collapses a parent whose child is selected, hides and shows the sidebar with Cmd-B, and the parent stays collapsed
- [ ] #2 The expanded set and the reveal bookkeeping live in one owner, with no one-line wrapper hook
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:27:53Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
