---
id: TASK-341
title: 'A click on Start thread is lost while pi is starting: no thread and no error'
status: To Do
assignee: []
created_date: '2026-12-11T22:10:13Z'
updated_date: '2027-01-01T11:21:10Z'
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

Restored 2027-01-01 from TASK-470.7 (PR #327), by the workflow lead's decision on the out-of-scope card. The symptom was seen again and the cause is now logged. It is the 'lost click' case, not a lost error.

Cause: on the New thread screen Start is enabled while pi has no runtime snapshot (waitingForPi=true, requiresModelSelection=false). When the first snapshot arrives, requiresModelSelection is true for about 60 ms and the button is disabled (new-thread-view.tsx, `disabled={starting || !hasContent || modelOnboarding.requiresModelSelection}`; the value comes from deriveModelOnboardingState in model-onboarding.ts). A pointerdown in that time gives no click event, so startThread is never called. Nothing tells the user.

Log of the lost click, on jk a2d71077a with temporary logging, ms since start:
- 1946 waitingForPi=true, requiresModelSelection=false (button enabled)
- 2273 test calls click
- 2321 snapshot arrives: waitingForPi=false, requiresModelSelection=true (button disabled)
- 2345 pointerdown on Start thread, disabled=true; no mousedown, mouseup or click follows
- 2385 requiresModelSelection=false again
- 62658 no thread after 60 s

How often: 1 of the first 10 logged attempts on jk, at load about 150 to 950. Also once on the TASK-470.7 branch (screenshot matches, no log of that run).

Test that shows it: apps/desktop/tests/core/phone-start-live.spec.ts, 'a thread started on the New thread screen still shows its work and its question live'. CI does not run tests/core.

Not known: why the first snapshot asks for a model for that short time. PR #327 changes newThreadDefaults and deriveModelOnboardingState, so check the behaviour again after it is merged.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:25:57Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite. Seen once, not reproduced in 152 runs.

---
<!-- COMMENTS:END -->
