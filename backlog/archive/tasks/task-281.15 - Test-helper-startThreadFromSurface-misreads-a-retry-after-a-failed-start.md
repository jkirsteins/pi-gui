---
id: TASK-281.15
title: Test helper startThreadFromSurface misreads a retry after a failed start
status: To Do
assignee: []
created_date: '2026-12-11T22:20:42Z'
updated_date: '2026-12-13T17:38:19Z'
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
- [ ] #3 startThreadFromSurface succeeds when the thread opens and its first run fails fast with an error banner
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Second case with the same cause, found by the PR #85 implementer after the jk merge. In new-thread-project-picker "choosing a project starts the new thread in it", startThreadFromSurface (electron-app.ts around line 2113) failed in strict mode: `composer.or(startError)` matched 2 elements. One was the opened thread's composer. The other was a `composer-error-banner` ("OpenAI API error (401) invalid_api_key") from the new thread's first run, which failed fast. The conversation's error banner has the same test id as the New thread start error, so the helper cannot tell them apart. It passed 6 of 6 reruns, so it is a race. Fix together: the helper should match only the New thread surface's own start error from the current attempt.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:38:19Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
