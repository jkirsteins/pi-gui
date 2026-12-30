---
id: TASK-473.35
title: >-
  After /tree, the transcript can keep showing the old branch while pi continues
  from the new one (desktop and phone)
status: To Do
assignee: []
created_date: '2026-12-30T01:24:56Z'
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
- [ ] #1 After /tree, the transcript shows the chosen branch within 150 ms and keeps it after a thread switch, on desktop and phone
- [ ] #2 After an app restart the thread shows the branch pi continues from
- [ ] #3 tree-command.spec.ts passes 10 runs in a row
<!-- AC:END -->
