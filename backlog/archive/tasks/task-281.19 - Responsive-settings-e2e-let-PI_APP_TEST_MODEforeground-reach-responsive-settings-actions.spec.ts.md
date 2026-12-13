---
id: TASK-281.19
title: >-
  Responsive settings e2e: let PI_APP_TEST_MODE=foreground reach
  responsive-settings-actions.spec.ts
status: To Do
assignee: []
created_date: '2026-12-12T09:47:31Z'
updated_date: '2026-12-13T17:38:33Z'
labels:
  - desktop
  - testing
dependencies: []
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 379000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #102 (TASK-204.7, change migrate-settings-actions): `launchWith` in apps/desktop/tests/core/responsive-settings-actions.spec.ts:31 pins `testMode: "background"`, which overrides `PI_APP_TEST_MODE=foreground`. So a foreground evidence run of that file (visible window, screenshots) cannot be started with the environment variable. The checks still drive real Electron, so this is a limit on the foreground evidence, not a scenario failure. Let the environment variable decide the mode, as other core specs do.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Running responsive-settings-actions.spec.ts with PI_APP_TEST_MODE=foreground opens a visible Electron window
- [ ] #2 Without the variable the spec still runs in background mode
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:38:33Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
