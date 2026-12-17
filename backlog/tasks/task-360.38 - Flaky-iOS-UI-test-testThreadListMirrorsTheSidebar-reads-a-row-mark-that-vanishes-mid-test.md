---
id: TASK-360.38
title: >-
  Flaky iOS UI test: testThreadListMirrorsTheSidebar reads a row mark that
  vanishes mid-test
status: To Do
assignee: []
created_date: '2026-12-17T12:53:30Z'
labels:
  - ios
  - tests
  - flaky
dependencies: []
parent_task_id: TASK-360
priority: medium
type: bug
ordinal: 571000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the TASK-360.31 monitor gate (PR #176) on 2026-12-17. apps/ios/PiUITests/DemoTests.swift testThreadListMirrorsTheSidebar failed at `XCTAssertLessThan(part(row.id, "mark").frame.maxX, title.frame.minX + 1)` with inf < 57: the mark existed when checked, then was gone when its frame was read, most likely because the demo's running thread changed state mid-test on a loaded Mac. It passed at the PR gate. The user chose to skip flaky tests and backlog them; the test is skipped with XCTSkipIf naming this task. Fix: remove the skip and read the row's parts from one snapshot, or keep demo state fixed during the test.

Related tasks: TASK-360.31, TASK-360.36
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 testThreadListMirrorsTheSidebar runs without the skip and passes reliably on a loaded Mac
<!-- AC:END -->
