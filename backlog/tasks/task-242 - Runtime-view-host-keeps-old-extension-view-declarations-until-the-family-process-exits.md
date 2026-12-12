---
id: TASK-242
title: >-
  Runtime view host keeps old extension view declarations until the family
  process exits
status: Done
assignee: []
created_date: '2026-12-08T12:42:20Z'
updated_date: '2026-12-12T15:32:31Z'
labels:
  - desktop
  - runtime
  - extensions
dependencies: []
references:
  - packages/pi-sdk-driver/src/process/runtime-view-host.ts
  - https://github.com/jkirsteins/pi-gui/pull/49
parent_task_id: TASK-281
priority: low
type: bug
ordinal: 249000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: review note on TASK-147 (PR #49). In the runtime process, `runtime-view-host.ts` (around line 53) keeps a strong `declarations` map that is never cleared on unregister, reload or generation invalidation. In a long-lived thread family, old extension view backend closures stay in memory until the family's process exits, although a separate WeakMap exists for them. Small leak per reload; grows with reloads in one family.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After an extension view is unregistered, or its thread's extensions reload, the runtime holds no reference to the old declaration or its backend
- [ ] #2 A test shows the declarations map does not grow across repeated reloads in one family process
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: release-runtime-view-declarations (epic workflow subtask of TASK-281).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #108: https://github.com/jkirsteins/pi-gui/pull/108
<!-- SECTION:FINAL_SUMMARY:END -->
