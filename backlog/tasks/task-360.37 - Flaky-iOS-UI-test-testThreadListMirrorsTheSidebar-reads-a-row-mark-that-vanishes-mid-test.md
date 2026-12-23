---
id: TASK-360.37
title: >-
  Flaky iOS UI test: testThreadListMirrorsTheSidebar reads a row mark that
  vanishes mid-test
status: To Do
assignee: []
created_date: '2026-12-17T12:51:32Z'
labels:
  - ios
  - tests
  - flaky
dependencies: []
parent_task_id: TASK-360
priority: medium
type: bug
ordinal: 570000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the TASK-360.31 monitor gate (PR #176) on 2026-12-17. In apps/ios/PiUITests/DemoTests.swift, testThreadListMirrorsTheSidebar failed at the line `XCTAssertLessThan(part(row.id, "mark").frame.maxX, title.frame.minX + 1)` with "inf is not less than 57". The mark existed when checked, then was gone when its frame was read. Most likely the demo's running thread changed state mid-test on a loaded Mac. The same test passed at the PR gate. The user chose to skip flaky tests and backlog them. The test is skipped with `try XCTSkipIf(true, "Flaky: ... TASK-360.37")`. The fix should remove the skip and read the row's parts from one snapshot, or keep the demo state fixed during the test.

Related tasks: TASK-360.31, TASK-360.36
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 testThreadListMirrorsTheSidebar runs without the skip and passes reliably on a loaded Mac
<!-- AC:END -->
