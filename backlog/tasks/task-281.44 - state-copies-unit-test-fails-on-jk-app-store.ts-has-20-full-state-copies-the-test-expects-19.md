---
id: TASK-281.44
title: >-
  state-copies unit test fails on jk: app-store.ts has 20 full-state copies, the
  test expects 19
status: Done
assignee: []
created_date: '2026-12-15T18:29:50Z'
updated_date: '2026-12-15T21:45:40Z'
labels:
  - desktop
  - performance
  - tests
dependencies: []
references:
  - apps/desktop/tests/unit/state-copies.spec.ts
  - apps/desktop/electron/application/app-store.ts
  - https://github.com/jkirsteins/pi-gui/pull/157
parent_task_id: TASK-281
priority: medium
type: bug
ordinal: 490000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: apps/desktop/tests/unit/state-copies.spec.ts, test "a whole-state copy shares the children and copies the rest", fails on current jk. It counts the calls `copyStateSharingChildren(this.state)` in apps/desktop/electron/application/app-store.ts and expects exactly 19 (line 120, `toHaveLength(19)`). origin/jk has 20 such calls (checked on 2026-12-15 by the TASK-281.41 lead and the epic workflow).

Found by: TASK-281.41 (PR #157), whose implementer merged jk into its branch; the test passed on that branch before the merge. TASK-281.41 did not touch app-store.ts or the test.

Likely source: phone view commit 7f0f7e81 (TASK-360 work) added one more store method that returns a full state copy, without updating the count.

Fix: either raise the count to 20, or decide whether the new phone method should return a full state copy at all (full-state copies cost main time: see TASK-281.5 and TASK-281.40), and change the method if not.

Related tasks: TASK-281.5, TASK-360, TASK-281.41.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 apps/desktop/tests/unit/state-copies.spec.ts passes on jk
- [ ] #2 The new full-state copy from 7f0f7e81 is either kept with a stated reason in the task notes, or replaced by a smaller return value
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: state-copies-count-20. The 20th copyStateSharingChildren(this.state) comes from b256a7a4 (saved phones, Settings), not 7f0f7e81: the non-macOS early return of setRemoteRelayUrl. Kept: it is a Settings IPC reply that must return DesktopAppState, like setPhoneAccessEnabled; it runs only off macOS and only on a user save, so it is off every hot path. Fix: raise the test count to 20.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #158: https://github.com/jkirsteins/pi-gui/pull/158
<!-- SECTION:FINAL_SUMMARY:END -->
