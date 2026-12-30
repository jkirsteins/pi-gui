---
id: TASK-473.5
title: 'Phone: retire demo mode entirely'
status: Done
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-26T12:12:01Z'
labels:
  - ios
  - remote
  - testing
dependencies: []
parent_task_id: TASK-473
priority: high
type: chore
ordinal: 642000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user decided to retire the phone demo mode instead of adding delayed and held replies to it (originally this task asked for a test-only latency knob in DemoHost so phone tests could see waiting states). The workflow thread is adding a separate foundation subtask for a shared client core and its test host, which will give phone tests their waiting-state seam.
Scope: delete the demo host (crates/pi-remote-core/src/demo.rs and its wiring in the core: StartDemo, DemoTick, the Demo connection state), the "Try demo" button on the iOS pairing screen, the demo-only tests (iOS DemoTests* UI tests, core tests that exist only for the demo), and the docs that describe the demo (for example decision 8 in docs/remote-architecture.md). Every other test keeps passing. No replacement test seam is built here.
Known consequence: App Review then has no desktop-free path; the pull request notes this, and the workflow thread raises it with the user.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The core has no demo host, no StartDemo or DemoTick events and no Demo connection state
- [ ] #2 The iOS app has no Try demo button and no DemoTests UI tests
- [ ] #3 Docs no longer describe a demo mode
- [ ] #4 Every remaining core and iOS test passes
- [ ] #5 The pull request notes that App Review has no desktop-free path
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: phone-demo-delayed-replies (scope changed to demo removal by user decision).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #264: https://github.com/jkirsteins/pi-gui/pull/264
<!-- SECTION:FINAL_SUMMARY:END -->
