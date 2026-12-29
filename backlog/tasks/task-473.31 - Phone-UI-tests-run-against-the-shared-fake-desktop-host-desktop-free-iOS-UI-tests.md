---
id: TASK-473.31
title: >-
  Phone UI tests run against the shared fake desktop host (desktop-free iOS UI
  tests)
status: Done
assignee: []
created_date: '2026-12-27T00:54:35Z'
updated_date: '2026-12-29T20:28:26Z'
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
- [x] #1 The normal iOS UI test command runs the app against a fake desktop program on the Mac, with no desktop app and no relay running, and release builds contain nothing new
- [x] #2 The fake desktop serves a project, a scrollable thread list with a running and a needs-you thread, and a transcript, and shows a sent message back
- [x] #3 UI tests for the status subtitle, the shrinking Threads title and the sent message showing in the thread pass against it
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-29: OpenSpec change phone-ui-tests-fake-desktop. Confirmed in the workflow thread: the fake desktop is a program on the Mac that the app reaches through the existing DEBUG pairing seam, not a fake inside the app. Dropped from the acceptance criteria: serving a backlog (no test here uses it, TASK-473.32 adds it), and delay, hold and fail plans in UI tests (back with the first UI test that needs a waiting or failed state, for example for TASK-473.7). The slide-in motion is tested only if it can be measured reliably.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #312 (OpenSpec change phone-ui-tests-fake-desktop). `ios.mjs test` now runs a fake desktop program on the Mac (crates/pi-remote-node/examples/fake_desktop.rs), and the normal debug app connects to it over its normal encrypted connection. FakeDesktopTests covers the "Running" and "Needs you" subtitle, the shrinking "Threads" title and a sent message. Script checks prove that the program ends with the run and that the app holds no part of it. Not covered: the slide-in motion of a sent message (see TASK-473.7) and backlog data (TASK-473.32).
<!-- SECTION:FINAL_SUMMARY:END -->
