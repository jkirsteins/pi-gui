---
id: TASK-281.17
title: Errors set in the window vanish when main pushes new state
status: To Do
assignee: []
created_date: '2026-12-12T04:27:40Z'
labels:
  - desktop
  - renderer
  - ux
dependencies: []
references:
  - apps/desktop/tests/core/composer-image-limits.spec.ts
  - TASK-204.6
  - TASK-204.9
parent_task_id: TASK-281
priority: medium
type: bug
ordinal: 377000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-11 by the TASK-204.6 implementer (composer actions on the action helper) while fixing a flake in composer-image-limits.spec.ts that failed 7 of 20 runs on jk too.

Bug: some errors are set only in the renderer, for example "image too large" on a drop or paste. `setComposerLimitError` writes them into the window's own copy of the app state (`lastError`). Any state push from main replaces that copy, and the pushed state has no such error, so the banner disappears milliseconds after it shows. In the test, the push was main marking the newly opened thread as viewed, about 250 ms after it opened. For the user, an error can flash and vanish before it can be read whenever anything else changes at the same moment.

TASK-204.6 fixed only the test (it waits for that push before dropping the file; 30 of 30 runs pass). Product behaviour is unchanged.

Fix direction (structural): keep window-owned errors outside the state main pushes, so a push cannot erase them. This matches TASK-204's renderer-owned UI state direction. It touches the composer error banner whose future TASK-204.9 decides, so TASK-204.9 should take this into account.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An error set in the window (for example image too large) stays visible after an unrelated state push from main, until the user dismisses it or acts
- [ ] #2 A test pushes state from main after such an error and checks it is still shown
<!-- AC:END -->
