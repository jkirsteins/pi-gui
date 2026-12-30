---
id: TASK-558
title: >-
  Phone: sliding a thread row to the right opens the thread when it has nothing
  to pause
status: To Do
assignee: []
created_date: '2026-12-30T11:27:07Z'
labels:
  - ios
dependencies: []
priority: low
type: bug
ordinal: 779000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: in the phone's thread list, a slide to the right on a row with no pause action (for example an idle thread) opens that thread, as if the user tapped it. No button shows. A slide that offers nothing should do nothing.

It matters more since PR #320 (change pause-from-thread-list), because sliding right is now the gesture for Pause and Resume, so people will do it more often. The user has not reported it; the implementer and the reviewer of PR #320 found it.

Evidence: PR #320 did not cause it. The reviewer put jk's exact ThreadListView.swift into a scratch simulator build, and the same right swipe opened both rows "idle-1" and "idle-2" with no pause button.

Where: apps/ios/Pi/Views/ThreadListView.swift (leading swipeActions, empty when the row has no pause action) and ThreadRowView.swift (the row is a plain Button). testARowPausesAndResumes in apps/ios/PiUITests/FakeDesktopTests.swift goes back to the list after such a swipe; that step can go once this is fixed.

Not known: whether a real finger on a device does the same as the simulator's swipe. Check this first.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A slide to the right on a thread row with no pause action leaves the phone on the thread list
- [ ] #2 A tap on the row still opens the thread, and a slide to the right on a row with a pause action still offers it
<!-- AC:END -->
