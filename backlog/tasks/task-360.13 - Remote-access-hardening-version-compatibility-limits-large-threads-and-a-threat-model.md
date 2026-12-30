---
id: TASK-360.13
title: >-
  Remote access hardening: version compatibility, limits, large threads and a
  threat model
status: Done
assignee: []
created_date: '2026-12-13T00:07:47Z'
updated_date: '2026-12-23T08:59:03Z'
labels:
  - remote
  - ios
  - relay
  - desktop
dependencies:
  - TASK-360.11
  - TASK-360.12
  - TASK-360.16
  - TASK-360.18
  - TASK-360.21
  - TASK-360.28
  - TASK-360.34
  - TASK-360.48
parent_task_id: TASK-360
priority: medium
type: task
ordinal: 433000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
App Store users will mix app and desktop versions, share one relay, and give the phone the power to run code on their machine. These must hold before a public release.

Needs: new threads and push notifications done, so the whole MVP surface is covered.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A written compatibility policy states which protocol versions each app and desktop release accept, and tests show an older and a newer peer get the update screen instead of errors
- [ ] #2 A threat model doc covers the relay operator, a network attacker, a stolen phone and a leaked QR code, with each mitigation linked to a test
- [ ] #3 Opening a thread with at least 5000 transcript entries pages older entries without loading everything, proven by cargo tests of the core's paging
- [ ] #4 Reconnect after a desktop restart, Mac sleep and wake, relay redeploy, a network switch and a long time in the background is covered by focused tests of the core and bridge state machines with simulated time and events. No end-to-end runs
- [ ] #5 A load test against the local Workers runtime shows the relay limits hold with 100 rooms in parallel, and the result is recorded
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-17, for every future task in this epic: no end-to-end tests. Scenario checks are only focused tests on what the task changed: cargo tests, desktop unit tests, and Workers-runtime tests for the relay. No Electron e2e runs, no iOS simulator UI tests, no real-desktop or live-relay runs, and no screenshot checks. iOS visual work is checked by the user on the TestFlight build that every push to `jk` produces. If an existing e2e test fails, it is handled separately, not inside the task. Leads decline any design that needs an e2e check.

OpenSpec change: remote-access-hardening. Compatibility policy decided by the user: keep every older protocol version; raise the minimum only on a change that cannot be backward compatible, and only to a version that shipped in an earlier release of both app and desktop.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #220 merged. Changes:
- **Compatibility policy:** written in crates/pi-remote-protocol/README.md. Every older protocol version stays accepted. The minimum is raised only for a breaking change, and only to a version that both the app and the desktop already shipped.
- **Update screen fix:** a paired phone on an incompatible desktop now keeps its socket and recovers by itself.
- **Threat model:** new docs/remote-threat-model.md, with every mitigation linked to a test that exists. The check parses Rust tests with syn and lists node tests without running them.
- **Large threads:** a test shows a 5000-entry thread loads page by page.
- **Reconnect:** core and bridge tests cover desktop restart, sleep and wake, relay redeploy, network switch and a long time in the background.
- **Relay load test:** 100 rooms in parallel, with the run recorded in the relay README.
<!-- SECTION:FINAL_SUMMARY:END -->
