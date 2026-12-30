---
id: TASK-473.22
title: >-
  Stop shows "Stopping" on the thread at once and cannot be tapped twice
  (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-26T03:55:05Z'
updated_date: '2026-12-29T23:42:45Z'
labels:
  - desktop
  - ios
  - ux
dependencies:
  - TASK-473.17
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 675000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why (2026-12-26 follow-up audit, helper thread 750ae547): on desktop the button shows "Stopping..." but the thread keeps "Working..." until the abort finishes (app-store-composer.ts:1358-1380). On the phone the desktop replies at once (phone-commands.ts:104-108), so the spinner ends and Stop comes back while the thread still shows Running; the core tracks no pending stop (pi-remote-core app.rs:523-538), so the user may tap again.
Scope: an optimistic "Stopping" thread state in the shared client core until the status changes; Stop is disabled meanwhile. Related: TASK-345 (Working... after the final reply).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With the status change held, the thread shows Stopping within 100 ms of Stop and Stop is disabled, on desktop and phone
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: stop-shows-stopping. Confirmed scope: the open thread's working line, header and phone composer say Stopping; not the thread list, sub-threads or a stop made on the other device. The phone also gets the real result of a stop.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Stop shows "Stopping..." on the open thread at once and cannot be pressed twice, on desktop and phone. The state lives in the shared Rust core (crates/pi-client-core/src/stops.rs). The desktop answers a phone stop when it is done, with the real result.

Merged: PR #311 (e25a266da) and PR #314 (8b2a0d3f2, spec archive).

Criterion 1: the 100 ms is measured on the desktop. On the phone the simulator check allows 2 seconds; the simulator check does not run in CI.

Not tested: a real iPhone, older app versions. Accepted in review: in a rare case (a sub-thread lost its session lock) the phone gets a stop error a moment before the run below has ended.
<!-- SECTION:FINAL_SUMMARY:END -->
