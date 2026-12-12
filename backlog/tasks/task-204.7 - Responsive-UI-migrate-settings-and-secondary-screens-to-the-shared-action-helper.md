---
id: TASK-204.7
title: >-
  Responsive UI: migrate settings and secondary screens to the shared action
  helper
status: Done
assignee: []
created_date: '2026-12-07T11:15:36Z'
updated_date: '2026-12-12T16:37:58Z'
labels:
  - desktop
  - renderer
  - ux
dependencies:
  - TASK-204.2
references:
  - apps/desktop/src/app/secondary-surfaces.tsx
parent_task_id: TASK-281
priority: medium
type: enhancement
ordinal: 208000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-204. Depends on TASK-204.2 (shared action helper, slow-main test hook).

Move the 20 updateSnapshot call sites in apps/desktop/src/app/secondary-surfaces.tsx (settings, model settings, theme, notifications and similar screens) to the shared action helper: pending state after a short delay, de-dup, inline errors next to the control. Settings that are pure UI preferences may apply optimistically with rollback on error.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every action in secondary-surfaces.tsx that calls main uses the shared helper
- [ ] #2 With main slowed by the test hook, a core e2e test changes a setting and sees a pending state, and a forced failure shows an inline error and restores the old value
- [ ] #3 Existing settings core e2e specs still pass
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: migrate-settings-actions. Scope (user decision via workflow thread): all user actions in secondary-surfaces.tsx, plus MCP Sign in / Cancel sign-in / Sign out in settings-mcp-section.tsx and the custom-endpoint probe-models button. Read-only loads on screen open stay out of scope.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #102: https://github.com/jkirsteins/pi-gui/pull/102
<!-- SECTION:FINAL_SUMMARY:END -->
