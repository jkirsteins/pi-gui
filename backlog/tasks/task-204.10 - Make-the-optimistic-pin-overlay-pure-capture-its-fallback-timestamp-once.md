---
id: TASK-204.10
title: 'Make the optimistic pin overlay pure: capture its fallback timestamp once'
status: Done
assignee: []
created_date: '2026-12-07T12:27:55Z'
updated_date: '2026-12-12T11:06:20Z'
labels:
  - desktop
  - renderer
dependencies: []
references:
  - apps/desktop/src/app/actions/state-patches.ts
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 218000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from TASK-204.2 (PR #47). apps/desktop/src/app/actions/state-patches.ts:63 reads the wall clock each time the pin overlay is applied, so reapplying the same patch to a later snapshot can change the provisional pinnedAt value. Capture the fallback timestamp when the patch is created so patches are pure.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Applying the same pin overlay to two snapshots at different times yields the same provisional pinnedAt, covered by a unit test
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: pure-pin-overlay
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #104: https://github.com/jkirsteins/pi-gui/pull/104
<!-- SECTION:FINAL_SUMMARY:END -->
