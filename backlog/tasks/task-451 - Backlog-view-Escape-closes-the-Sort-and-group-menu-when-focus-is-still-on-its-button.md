---
id: TASK-451
title: >-
  Backlog view: Escape closes the "Sort and group" menu when focus is still on
  its button
status: To Do
assignee: []
created_date: '2026-12-22T03:28:43Z'
labels:
  - desktop
  - ux
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/153
priority: low
type: bug
ordinal: 598000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the desktop Backlog view (`apps/desktop/src/features/backlog/backlog-view.tsx`), the toolbar's "Sort and group" menu (the button labelled with the current sort, e.g. "Manual order") does not close on Escape when it was opened with the keyboard and focus is still on its button. The only Escape handler sits on the popover (`role="menu"`), which is a sibling of the button, so a keydown from the button never reaches it.

Found during review of PR #153 (https://github.com/jkirsteins/pi-gui/pull/153, change `backlog-filters-and-epics`), where the new Filter menu had the same bug. There it was fixed by moving the Escape handler to the wrapper element that holds both the button and the popover (`.backlog-filter`), so key events from either one reach it. Apply the same fix to the sort menu's wrapper (`.backlog-sort`). The repository picker menu next to the title may have the same pattern; check it too.

Test: an Electron test in `apps/desktop/tests/core/backlog-viewer.spec.ts` (run with `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer`) that focuses the sort button, presses Enter, presses Escape and expects the menu gone. PR #153 adds a similar test for the Filter menu ("escape closes the filter menu from its button").
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Opening the Sort and group menu with Enter and pressing Escape without moving focus closes the menu
- [ ] #2 An Electron test covers it and fails without the fix
<!-- AC:END -->
