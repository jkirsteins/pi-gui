---
id: TASK-281.15
title: Test helper startThreadFromSurface misreads a retry after a failed start
status: To Do
assignee: []
created_date: '2026-12-11T22:20:42Z'
labels:
  - desktop
  - testing
dependencies: []
references:
  - apps/desktop/tests/helpers/electron-app.ts
  - TASK-62
  - https://github.com/jkirsteins/pi-gui/pull/85
parent_task_id: TASK-281
priority: low
type: bug
ordinal: 375000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Open review finding of PR #85 (TASK-62), merged with it at the user's request after the review round limit.

tests/helpers/electron-app.ts (around line 2035): after a failed New thread start, clicking Start thread again on the same draft leaves the old error banner on screen next to the new "Starting thread..." button. The helper then reports "click did not register" although the retry worked and the thread opened.

Fix: the helper ignores an error banner from an earlier attempt (for example by noting it before the click). Reproduced in Electron by the PR #85 reviewer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 startThreadFromSurface succeeds on a retry after a failed start when the thread opens
- [ ] #2 A test covers the retry case
<!-- AC:END -->
