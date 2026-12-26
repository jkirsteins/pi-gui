---
id: TASK-360.36
title: >-
  Flaky iOS UI test: testComposerSendsSteersQueuesAndStops depends on demo
  stream timing
status: Done
assignee: []
created_date: '2026-12-17T11:42:37Z'
updated_date: '2026-12-26T12:13:41Z'
labels:
  - ios
  - tests
  - flaky
dependencies: []
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 567000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the TASK-360.31 implementer on 2026-12-17. `apps/ios/PiUITests/DemoTests.swift` testComposerSendsSteersQueuesAndStops is time-driven: the demo reply (crates/pi-remote-core/src/demo.rs) streams for a few seconds, and the test must type Hi / Use X / Then Y inside that window. On a loaded Mac the reply ends before the test taps Queue, so it fails with varying assertions (steer/queue button missing, queued text shown early). Seen failing 3 times and passing 4 times in `node apps/ios/scripts/ios.mjs test`. The user chose to backlog flaky tests rather than fix them in TASK-360.31.

Possible fixes: lengthen the demo reply stream, or let the demo hold a reply open until the test releases it, so the test does not depend on timing.

Related tasks: TASK-360.31, TASK-360.32
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 testComposerSendsSteersQueuesAndStops passes reliably on a loaded Mac and no longer depends on how long the demo reply streams
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Disabled in TASK-360.31 (PR #176) with `throw XCTSkip("Flaky: ... TASK-360.36")` at the top of the test, at the user's request. Fixing it includes removing that skip.

2026-12-17: TASK-360.32 removes the skipped `testComposerSendsSteersQueuesAndStops` and replaces it with a running-thread test that has no 60-second queue wait. Close this task as a duplicate of TASK-360.32 once TASK-360.32 merges.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed without a merge: Nothing to fix: TASK-360.32 (PR #189) removed testComposerSendsSteersQueuesAndStops and its XCTSkip, and commit fe3e10ec7 later removed the iOS demo mode and DemoTests.swift entirely. The task notes asked to close it as a duplicate of TASK-360.32 once that merged.
<!-- SECTION:FINAL_SUMMARY:END -->
