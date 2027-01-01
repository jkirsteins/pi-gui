---
id: TASK-341
title: >-
  New thread start once showed no error banner and no thread (seen once, not
  reproduced in 152 runs)
status: To Do
assignee: []
created_date: '2026-12-11T22:10:13Z'
updated_date: '2026-12-13T17:25:57Z'
labels:
  - desktop
  - ux
  - testing
dependencies: []
references:
  - TASK-62
  - https://github.com/jkirsteins/pi-gui/pull/85
priority: low
type: bug
ordinal: 373000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-11 while fixing review findings on PR #85 (TASK-62, desktop app quits promptly), epic TASK-281.

What happened: in 1 of 4 trial runs by the implementer, a New thread start that should fail showed no error banner and no thread within 8 s. The prompt was kept and the Start thread button was enabled again. Every other run showed the error banner as expected.

What the designer found:
- Not reproduced in 152 more runs with logging, at machine load 45 to 74. Every start reached main, main answered in about 0.1 s, and the banner showed.
- Nothing in the New thread code clears the error without a user action (typing, choosing a project, adding an attachment).
- The trace of that one run cannot tell a lost click (start never reached main) from a lost error (main answered, error not shown). The second would be a real user-facing bug: the user clicks and sees nothing happen.
- TASK-62's new test reports how many start calls main received, so a repeat in CI names the cause.

To do if it shows up again: use the start-call count from the failing run to tell the two cases apart, then fix the cause. Close if it never recurs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A failing New thread start always shows its error or opens the thread, never neither
- [ ] #2 The cause of the seen case (lost click or lost error) is named, or the task is closed after it does not recur
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Seen again by the PR #85 reviewer in fix round 2 (TASK-62). The new test new-thread-start.spec.ts:175 ("startThreadFromSurface reports a rejected start as a failed start") failed once with zero start calls in main: the Start thread click completed, but main never saw the request. The cause was not found. Evidence: /tmp/pi-pr85-r2.8h5MGO. So the 'lost click' case (0 calls) has now been seen, not a lost error.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:25:57Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite. Seen once, not reproduced in 152 runs.

---
<!-- COMMENTS:END -->
