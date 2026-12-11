---
id: TASK-204.4
title: 'Responsive UI: instant thread and workspace selection with a loading state'
status: In Progress
assignee: []
created_date: '2026-12-07T11:15:15Z'
updated_date: '2026-12-11T16:26:54Z'
labels:
  - desktop
  - renderer
  - ux
dependencies:
  - TASK-204.2
references:
  - apps/desktop/src/app/App.tsx
  - apps/desktop/src/features/threads/hooks/use-workspace-menu.tsx
  - apps/desktop/electron/application/app-store.ts
parent_task_id: TASK-281
priority: high
type: feature
ordinal: 205000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-204. Depends on TASK-204.2 (shared action helper, slow-main test hook).

Today selecting a thread (api.selectSession, App.tsx:831) or workspace (api.selectWorkspace, use-workspace-menu.tsx:217) updates the UI only after main answers. Make the sidebar highlight and thread header switch at once; the transcript shows a "Loading history..." state until main's snapshot for that thread arrives. Main still owns selection for drafts, notifications and last-viewed times, so it must still be told, and a late snapshot for an older selection must not undo a newer click (rapid switching). Composer drafts must not leak between threads during the switch.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With main slowed by the test hook, clicking a thread highlights it and switches the header at once, and the transcript shows a loading state until main answers
- [ ] #2 Rapidly clicking several threads ends on the last one clicked, with no flip-back from late snapshots
- [ ] #3 Composer drafts stay with their own thread across a slowed switch
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
From TASK-204.3 (change instant-view-switching): view switches now go through runStateAction with an optimistic activeView patch (key `active-view`, `replacePending`). When thread selection becomes instant here, a selection must replace a pending view switch, otherwise the screen keeps the pending view until main answers.

OpenSpec change: instant-thread-selection
<!-- SECTION:NOTES:END -->
