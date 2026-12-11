---
id: TASK-204.3
title: >-
  Responsive UI: instant view switching (Settings, Skills, Extensions,
  Scheduled)
status: Done
assignee: []
created_date: '2026-12-07T11:15:06Z'
updated_date: '2026-12-11T16:25:47Z'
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
- [x] #1 With main slowed by the test hook, opening Settings, Skills, Extensions, Scheduled and going back to threads shows the new view without waiting for main
- [x] #2 Main still learns the active view, and a later snapshot does not revert it; multi-window and restart behaviour unchanged
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: instant-view-switching
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #89 (change instant-view-switching, archived as 2026-12-11-instant-view-switching, new spec openspec/specs/view-switching). View switches (Settings, Skills, Extensions, Scheduled, Backlog, New thread, back to threads) go through runStateAction with an optimistic activeView patch and a new `replacePending` ("latest wins") tracker option, in src/app/actions/view-switch.ts. The screen changes at once and main is told afterwards. Stale snapshots cannot flip the view back. A failed switch reverts to main's view and shows a dismissable alert below the title bar. Multi-window and restart behaviour are unchanged. Main, preload and IPC are untouched. 7 scenarios are covered by unit and core e2e tests. Review fix round 1 closed 3 findings. Follow-up: TASK-329.
<!-- SECTION:FINAL_SUMMARY:END -->
