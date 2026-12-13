---
id: TASK-73
title: >-
  Project picker menu focus polish: keep focus after Add folder and on clicks
  inside the menu
status: To Do
assignee: []
created_date: '2026-12-06T11:31:25Z'
updated_date: '2026-12-13T17:27:12Z'
labels:
  - ux
  - a11y
milestone: m-1
dependencies: []
priority: low
type: enhancement
ordinal: 72000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from TASK-54 / PR #3 (2026-12-06), apps/desktop/src/features/threads/project-picker-menu.tsx:
1. (lines ~94-96) A mouse click on a part of the open menu that can't take focus (the divider or the popover padding) closes the menu. Focus moves to the body, so the root onBlur sees a null relatedTarget. ReviewMenu (features/workbench/review-menu.tsx) has the same pattern, so fix both or extract a shared fix. Reproduce: with 18 projects, separator.click({ force: true }) -> the menu closes.
2. (lines ~145-148) Activating "Add folder..." unmounts the focused item without moving focus, so focus falls to the document body after both a pick and a cancel. Project items already return focus to the trigger.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Clicking the divider or padding of an open project picker menu keeps it open
- [ ] #2 After Add folder... (picked or cancelled) focus is on the project picker button
- [ ] #3 ReviewMenu gets the same click-inside fix or a reason it should not is recorded
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:27:12Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
