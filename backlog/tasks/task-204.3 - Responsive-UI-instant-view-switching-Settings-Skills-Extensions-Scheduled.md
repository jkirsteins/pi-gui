---
id: TASK-204.3
title: >-
  Responsive UI: instant view switching (Settings, Skills, Extensions,
  Scheduled)
status: In Progress
assignee: []
created_date: '2026-12-07T11:15:06Z'
updated_date: '2026-12-11T14:40:48Z'
labels:
  - desktop
  - renderer
  - ux
dependencies:
  - TASK-204.2
references:
  - apps/desktop/src/app/App.tsx
  - apps/desktop/electron/application/app-store.ts
parent_task_id: TASK-281
priority: high
type: feature
ordinal: 204000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-204. Depends on the foundation subtask (TASK-204.2) for the slow-main test hook.

Today switching view (api.setActiveView, App.tsx:468, :669, :818, use-new-thread-controller.tsx:200) changes the screen only after main answers. Make the renderer change the view at once and tell main afterwards (main still stores activeView per window and uses it, for example app-store.ts setActiveView). Main's later snapshot must not flip the view back. Multi-window behaviour must stay correct.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With main slowed by the test hook, opening Settings, Skills, Extensions, Scheduled and going back to threads shows the new view without waiting for main
- [ ] #2 Main still learns the active view, and a later snapshot does not revert it; multi-window and restart behaviour unchanged
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: instant-view-switching
<!-- SECTION:NOTES:END -->
