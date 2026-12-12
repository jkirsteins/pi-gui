---
id: TASK-204.11
title: >-
  Show progress text visibly next to the action spinner, not only as accessible
  name and tooltip
status: Done
assignee: []
created_date: '2026-12-07T12:27:55Z'
updated_date: '2026-12-12T14:36:22Z'
labels:
  - desktop
  - renderer
  - ux
dependencies: []
references:
  - apps/desktop/src/app/actions/action-feedback.tsx
parent_task_id: TASK-281
priority: low
type: enhancement
ordinal: 219000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from TASK-204.2 (PR #47). In apps/desktop/src/app/actions/action-feedback.tsx the progress text ("Archiving...", "Pinning...") is only the spinner's accessible name and hover title; nothing is visible at rest. TASK-204 asks for visible progress text for long work. Decide where visible text fits in the thread row, folder row and header, and show it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A pending action's progress text is visible next to its spinner without hovering, covered by a core e2e test
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: show-visible-action-progress-text. Scope decided 2026-12-12: visible text only in the thread row, folder row and chat header (opt-in on ActionPendingIndicator); compact controls keep spinner plus tooltip.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #105: https://github.com/jkirsteins/pi-gui/pull/105
<!-- SECTION:FINAL_SUMMARY:END -->
