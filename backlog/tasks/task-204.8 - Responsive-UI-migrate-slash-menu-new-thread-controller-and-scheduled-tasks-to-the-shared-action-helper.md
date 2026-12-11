---
id: TASK-204.8
title: >-
  Responsive UI: migrate slash menu, new-thread controller and scheduled tasks
  to the shared action helper
status: To Do
assignee: []
created_date: '2026-12-07T11:15:44Z'
labels:
  - desktop
  - renderer
  - ux
dependencies:
  - TASK-204.2
references:
  - apps/desktop/src/features/conversation/hooks/use-slash-menu.tsx
  - apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx
  - apps/desktop/src/features/scheduled-tasks/scheduled-tasks-view.tsx
parent_task_id: TASK-281
priority: medium
type: enhancement
ordinal: 209000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-204. Depends on TASK-204.2 (shared action helper, slow-main test hook).

Move the remaining updateSnapshot call sites to the shared action helper: use-slash-menu.tsx (5), use-new-thread-controller.tsx (5, except the setActiveView call owned by the view-switching subtask TASK-204.3), scheduled-tasks-view.tsx (3), App.tsx and use-desktop-commands.ts call sites not covered by TASK-204.3/204.4/204.5. Starting a new thread should show progress text such as "Starting thread...".
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every remaining renderer action that calls main uses the shared helper
- [ ] #2 With main slowed by the test hook, starting a new thread shows progress text and a double submit starts one thread
- [ ] #3 Existing new-thread, slash-command and scheduled-task core e2e specs still pass
<!-- AC:END -->
