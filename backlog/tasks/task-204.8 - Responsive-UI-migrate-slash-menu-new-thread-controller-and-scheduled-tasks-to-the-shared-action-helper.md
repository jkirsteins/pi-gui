---
id: TASK-204.8
title: >-
  Responsive UI: migrate slash menu, new-thread controller and scheduled tasks
  to the shared action helper
status: Done
assignee: []
created_date: '2026-12-07T11:15:44Z'
updated_date: '2026-12-12T12:40:48Z'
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: migrate-remaining-actions. Scope: every remaining updateSnapshot call site outside use-session-composer.tsx (TASK-204.6) and secondary-surfaces.tsx (TASK-204.7): use-slash-menu.tsx (5), use-new-thread-controller.tsx (login, logout, enable mention extension; start thread already migrated), scheduled-tasks-view.tsx (resume, pause, delete), App.tsx (session model, session thinking, extension dialog response, scheduled task interview, scheduled task save, enable mention extension), use-desktop-commands.ts (add folder), sidebar.tsx quick answer. Removes the now unused updateSnapshot props.

Decisions (workflow thread): (1) Build waits for TASK-204.6 (PR #100). The design reuses 204.6's composer-action-errors area and composerSendKey; the first build step merges jk and stops until 204.6 is in it. (2) The workflow board's "Approve N designs" button (workflow-board.tsx, direct respondToHostUiRequest), sidebar drag reorder, the tree and fork modals and OS calls stay out of scope; the PR description names them as known bypasses for TASK-204.9's static check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #103: https://github.com/jkirsteins/pi-gui/pull/103
<!-- SECTION:FINAL_SUMMARY:END -->
