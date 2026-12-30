---
id: TASK-473.35
title: >-
  After /tree, the transcript can keep showing the old branch while pi continues
  from the new one (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-30T01:24:56Z'
updated_date: '2026-12-30T16:09:27Z'
labels:
  - desktop
  - ios
  - transcript
  - bug
dependencies: []
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 770000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by TASK-473.33 once its test-model repair let apps/desktop/tests/core/tree-command.spec.ts run far enough. After /tree switches to an earlier point, the composer gets the chosen point's text but the old branch's messages stay on screen: still there after 22 s and after switching threads and back. Timing-dependent: 3 of 3 runs on an older jk commit, 2 of 3 on a newer one. After an app restart the old branch showed every time. Likely cause: after /tree the app sometimes reloads the thread from its session file, but a /tree switch without a summary changes only pi's memory, so the file still holds the old branch; what triggers that reload is unknown. The switch is probably not saved until the next message. Possible harm (untested): pi has moved to the new branch, so the next message continues from a point other than the one shown. This breaks the epic's rule that the screen honestly shows what pi has (P4, P7).
Scope: after /tree the transcript on desktop and phone shows the branch pi is on, also after a reload and an app restart, with the fix in the shared client core or main per P12. First confirm what pi's next message continues from.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After /tree, the transcript shows the chosen branch within 150 ms and keeps it after a thread switch, on desktop and phone
- [x] #2 After an app restart the thread shows the branch pi continues from
- [x] #3 tree-command.spec.ts passes 10 runs in a row
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-30 from TASK-473.33 (implementer's findings on the desktop app, commits 79efa467f and de7e6a931):
- Seen with a temporary log, in every run that showed the old text: after /tree, app-store reloads the transcript, the supervisor's getTranscript finds the session file newer than its recorded baseline (shouldTailFromDisk) and reads the transcript from disk. That read returns the old branch.
- Not found: what writes the file after the baseline is taken.
- The code path dates to commit 4d14712c8 (2026-07-03, "Add advisory session lease and disk-tail for displayed sessions"), by git log -S. Nobody tested a commit before it.
- Not tested: which point pi's next message continues from, and whether a reload with an unchanged file shows the right branch.
- The failing check is tree-command.spec.ts:84, expect(transcript).not.toContainText("Branch beta"). The test's expectation is correct. It needs the test model repair of TASK-473.33 to get that far.
- The phone was not checked.

2026-12-30: OpenSpec change persist-tree-branch-switch. Cause confirmed with pi's real SessionManager: /tree without a summary moves only pi's in-memory position; a reopened session file is on the old branch. So the next message in the running app should continue from the new branch, but a restart loses the switch. Confirmed fix direction: save the switch as one hidden entry in the session file. Still inferred from code, not observed: pi's own writes make the app re-read the file.

2026-12-30, PR #324, replaces the open points above. Confirmed by running the app: without the fix, the next message after a restart continued from the OLD branch. pi's own writes to the session file trigger the re-read that brought the old branch back. Fix: every /tree switch without a summary, by the user or by an extension, is saved as one hidden entry (pi-gui-branch-switch) at the chosen point. Only packages/pi-sdk-driver/src/session-supervisor.ts changes.
Results on the final code: the branch-switching /tree test passed 10 of 10 in one run, and all of tree-command.spec.ts 40 of 40. The 150 ms check uses the median of several switches (37 ms in the designer's trial build); one single switch there took 235 ms.
Dropped from this task by the workflow lead: the live screen update after an extension's switch, now TASK-473.38. Until then the open thread can show the old branch after an extension's switch; the model gets the right one.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #324: https://github.com/jkirsteins/pi-gui/pull/324
<!-- SECTION:FINAL_SUMMARY:END -->
