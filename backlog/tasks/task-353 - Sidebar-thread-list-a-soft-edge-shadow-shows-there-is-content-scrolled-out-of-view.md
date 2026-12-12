---
id: TASK-353
title: >-
  Sidebar thread list: a soft edge shadow shows there is content scrolled out of
  view
status: To Do
assignee: []
created_date: '2026-12-12T12:37:51Z'
labels:
  - desktop
  - ux
  - sidebar
dependencies: []
references:
  - apps/desktop/src/styles/sidebar.css
  - apps/desktop/src/features/threads/sidebar.tsx
priority: high
type: enhancement
ordinal: 401000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: when the left sidebar's thread list is scrolled, the top row is cut in half right under the fixed nav (Scheduled / Backlog / Settings), with a hard edge. It looks broken, and nothing tells the user that more rows sit above (screenshot shared in the thread that filed this, not stored). A soft shadow or fade at the edge is the common way to show that a list continues out of view, and it makes the cut row read as intentional.

No scroll-edge treatment exists in the desktop styles today (apps/desktop/src/styles/sidebar.css has none).

Notes for the design:
- Show the top edge only when the list is scrolled down, and the bottom edge only when more rows are below. Neither shows when the list fits.
- Subtle, in both light and dark themes and with the color presets; it must not cover row controls or make them hard to click.
- Keep it cheap: no work on every scroll frame that could add lag (see the TASK-281 responsiveness epic). A pure CSS approach is preferred if it meets the rules above.

Related: TASK-281 (responsiveness epic), TASK-81 (sidebar lead titles truncate too early).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the sidebar thread list is scrolled away from its top, a soft shadow or fade shows along the top edge of the list, under the fixed nav items
- [ ] #2 When more rows are below the visible area, a matching edge shows at the bottom of the list
- [ ] #3 With the list at its top, or fitting without scrolling, no top edge shows; at the bottom, no bottom edge shows
- [ ] #4 The edge looks right in light and dark themes, and rows and their controls under it stay clickable
- [ ] #5 Scrolling the list stays smooth: the edge adds no per-frame script work
- [ ] #6 An end-to-end test on the Electron app checks the top edge is absent at the top and present after scrolling, and the bottom edge is present only while rows remain below
<!-- AC:END -->
