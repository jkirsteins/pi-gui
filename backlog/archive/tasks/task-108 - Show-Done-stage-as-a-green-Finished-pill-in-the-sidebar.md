---
id: TASK-108
title: Show Done stage as a green "Finished" pill in the sidebar
status: Done
assignee: []
created_date: '2026-12-06T16:33:10Z'
updated_date: '2026-12-13T17:13:53Z'
labels:
  - sidebar
  - ui
dependencies: []
references:
  - apps/desktop/src/features/threads/sidebar.tsx
  - apps/desktop/src/styles/sidebar.css
priority: low
type: enhancement
ordinal: 108000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the thread sidebar, a lead thread's lifecycle stage is drawn as a pill badge ("Monitor", "Review", ...), but the Done stage is drawn as a small solid green circle with a check icon. It looks inconsistent next to the other stage pills.

Make Done use the same pill shape as the other stages, colored green, with a text label such as "Finished".

Where:
- apps/desktop/src/features/threads/sidebar.tsx `StageBadge` (~line 1884): renders `<CheckIcon />` when `stage === "Done"`; change to a text label (e.g. "Finished"), keep aria-label/title sensible.
- apps/desktop/src/styles/sidebar.css `.session-row__stage--done` (~line 1156) and `.session-row__stage--done svg`: replace the fixed 16x16 circle with a green variant of the base `.session-row__stage` pill (green border/text via `var(--success)`, optionally faint green background); drop the svg rule.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A thread in the Done stage shows a pill badge with the same shape, size and padding as the other stage badges
- [ ] #2 The Done pill is green and reads "Finished" (or the agreed label)
- [ ] #3 Other stage badges look unchanged
- [ ] #4 Verified in the running Electron app sidebar
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Done: shipped by OpenSpec change sidebar-done-pill (PR #13).
<!-- SECTION:NOTES:END -->
