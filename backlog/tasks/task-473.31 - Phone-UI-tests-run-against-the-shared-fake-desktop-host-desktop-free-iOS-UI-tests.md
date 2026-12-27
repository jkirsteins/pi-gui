---
id: TASK-473.31
title: >-
  Phone UI tests run against the shared fake desktop host (desktop-free iOS UI
  tests)
status: To Do
assignee: []
created_date: '2026-12-27T00:54:35Z'
labels:
  - ios
  - testing
dependencies:
  - TASK-473.17
parent_task_id: TASK-473
priority: high
type: chore
ordinal: 707000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-473.5 removed the phone demo, so iOS UI tests (XCUITest, apps/ios/PiUITests) can no longer reach a phone with projects and threads without a real desktop. The fake desktop host from TASK-473.17 (crates/pi-client-core/src/testing/host.rs) serves only Rust core tests, and the iOS app has no way to launch against it. Requested by the lead of "Phone glass UI and Settings" (change ios-glass-ui-and-settings, PR #260), which lost UI tests when the demo went away. Principle P11 of TASK-473.
Scope:
- A test-only launch switch (DEBUG only, for example a PI_TEST_* environment seam) that starts the iOS app against the fake host instead of the relay.
- The fake host serves projects, a thread list (running and needs-you threads), a backlog with tasks and a thread transcript, with its existing delay, hold and fail plans.
- UI tests that need nothing from PR #260: the thread screen's status subtitle ("Running", "Needs you"), the large "Threads" title shrinking on scroll, the slide-in of a sent message.
Not in scope: tests that need PR #260's tab bar, Backlog tab and headers; those are TASK-473 follow-up "Phone UI tests for the glass UI on the fake host".
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A DEBUG-only launch switch starts the iOS app against the fake desktop host, and release builds do not contain it
- [ ] #2 The fake host serves projects, a thread list, a backlog and a transcript, with delay, hold and fail plans
- [ ] #3 UI tests for the status subtitle, the shrinking Threads title and the sent-message slide-in pass against the fake host with no desktop
<!-- AC:END -->
