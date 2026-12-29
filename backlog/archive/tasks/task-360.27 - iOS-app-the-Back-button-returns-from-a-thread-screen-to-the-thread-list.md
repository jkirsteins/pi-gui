---
id: TASK-360.27
title: 'iOS app: the Back button returns from a thread screen to the thread list'
status: To Do
assignee: []
created_date: '2026-12-16T20:12:46Z'
updated_date: '2026-12-17T13:20:42Z'
labels:
  - ios
  - remote
dependencies: []
parent_task_id: TASK-360
priority: medium
type: bug
ordinal: 538000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the TASK-360.26 implementer on 2026-12-16. In the iOS simulator, tapping the Back button in a thread screen's navigation bar does not return to the thread list. A left edge swipe does go back. It was checked in a throwaway test. TASK-360.26's UI tests use an edge-swipe helper (`goBack()`) instead of the Back button for now.

The cause is unknown. It may be a real usability bug, or only a quirk of UI tests in the simulator. The navigation between the thread list and a thread came from TASK-360.8 (iOS walking skeleton).

The user chose to file it rather than fix it now. Check it on the user's real iPhone during TestFlight dogfooding (TASK-360.10). It is not part of the running epic workflow.

Related tasks: TASK-360.8, TASK-360.10, TASK-360.26
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The cause is found and recorded: either a real app bug or a simulator UI-test quirk
- [ ] #2 Tapping Back in a thread screen returns to the thread list, on a real iPhone and in the simulator UI tests
- [ ] #3 The UI tests use the Back button to leave a thread screen, and the edge-swipe workaround is removed or kept only where a swipe is what is under test
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Folded into TASK-360.31 (iOS app looks and works like the desktop app) on 2026-12-17. Close this as a duplicate when TASK-360.31 merges.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-17T13:20:42Z

---

Duplicate of TASK-360.31. Cause: the connection banner sat in a safeAreaInset around the whole NavigationStack; on iOS 26 it was drawn over the navigation bar and took the taps on Back. Fixed in PR #176 by moving the banner into each screen below its bar; UI tests use tapBack() again.

---
<!-- COMMENTS:END -->
