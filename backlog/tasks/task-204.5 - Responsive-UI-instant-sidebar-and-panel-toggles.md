---
id: TASK-204.5
title: 'Responsive UI: instant sidebar and panel toggles'
status: In Progress
assignee: []
created_date: '2026-12-07T11:15:22Z'
updated_date: '2026-12-11T21:05:31Z'
labels:
  - desktop
  - renderer
  - ux
dependencies:
  - TASK-204.2
references:
  - apps/desktop/src/app/use-desktop-commands.ts
  - apps/desktop/src/app/App.tsx
parent_task_id: TASK-281
priority: medium
type: feature
ordinal: 206000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-204. Depends on TASK-204.2 (slow-main test hook).

Sidebar collapse (setSidebarCollapsed, use-desktop-commands.ts:184), folder-group collapse (collapsedWorkspaceIds) and side panels open/close should change in the renderer at once and be persisted to main afterwards. A later snapshot must not flip the toggle back, and the state must survive restart as today.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With main slowed by the test hook, toggling the sidebar, a folder group and a side panel changes the UI at once
- [ ] #2 Toggle state still persists across restart, and a late snapshot does not revert a newer toggle
- [ ] #3 The thread grouping switch in the sidebar changes at once (optimistic, rollback on failure); in TASK-204.2 it is pending-only
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: instant-sidebar-toggles
<!-- SECTION:NOTES:END -->
