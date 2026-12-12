---
id: TASK-204.12
title: >-
  Slow-main test control: drop a delay's cancellation callback when its timer
  fires
status: Done
assignee: []
created_date: '2026-12-07T13:44:51Z'
updated_date: '2026-12-12T14:50:05Z'
labels:
  - desktop
  - testing
dependencies: []
references:
  - apps/desktop/tests/helpers/electron-app.ts
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 231000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from TASK-204.2 (PR #47). In apps/desktop/tests/helpers/electron-app.ts (around line 2234) a delay that finishes normally keeps its cancellation callback and timer handle in delayResolvers until the control is cleared. Long tests that keep the control installed grow that list. Remove the callback when its timer fires so the list holds only outstanding delays.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a delayed call finishes normally, the slow-main control holds no cancellation callback for it, covered by a test
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: drop-finished-delay-callbacks
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #106: https://github.com/jkirsteins/pi-gui/pull/106
<!-- SECTION:FINAL_SUMMARY:END -->
