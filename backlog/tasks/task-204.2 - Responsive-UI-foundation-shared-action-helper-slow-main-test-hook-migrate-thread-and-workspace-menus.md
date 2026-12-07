---
id: TASK-204.2
title: >-
  Responsive UI foundation: shared action helper, slow-main test hook, migrate
  thread and workspace menus
status: To Do
assignee: []
created_date: '2026-12-07T11:14:48Z'
updated_date: '2026-12-07T11:33:48Z'
labels:
  - desktop
  - renderer
  - performance
  - ux
dependencies: []
references:
  - apps/desktop/src/app/desktop-app-state.ts
  - apps/desktop/src/features/threads/hooks/use-workspace-menu.tsx
  - apps/desktop/src/features/threads/hooks/use-thread-actions.ts
  - apps/desktop/src/features/threads/sidebar.tsx
  - apps/desktop/electron/ipc/register-desktop-ipc.ts
parent_task_id: TASK-204
priority: high
type: feature
ordinal: 203000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Foundation subtask of TASK-204 (umbrella: keep the UI responsive). All other TASK-204 subtasks except the clipboard one depend on this.

Scope:
- One shared renderer helper/hook for actions that call main: idle -> pending -> success | error. While pending the control is disabled or the action de-duplicated (second click runs nothing). Pending indicator (spinner or progress text) appears only after a short delay (about 150 ms) to avoid flicker. Failures show inline next to the control.
- Before fixing the helper API, survey all ~69 updateSnapshot call sites (apps/desktop/src) so the API fits every later migration.
- A test hook that adds latency to main's IPC handlers (for example 2 s), usable from core e2e tests, never active in production.
- First migration: thread and workspace menu actions (use-thread-actions.ts, use-workspace-menu.tsx, sidebar.tsx call sites).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A shared helper gives actions an idle -> pending -> success | error lifecycle with delayed pending indicator, de-dup and inline errors
- [ ] #2 A test hook can add latency to main's IPC handlers in core e2e tests and is inert in production
- [ ] #3 Thread and workspace menu actions use the helper; with main slowed, a core e2e test shows their pending state and that a double click runs once
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: responsive-action-foundation
<!-- SECTION:NOTES:END -->
