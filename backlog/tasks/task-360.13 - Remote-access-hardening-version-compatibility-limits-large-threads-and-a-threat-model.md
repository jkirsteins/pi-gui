---
id: TASK-360.13
title: >-
  Remote access hardening: version compatibility, limits, large threads and a
  threat model
status: To Do
assignee: []
created_date: '2026-12-13T00:07:47Z'
updated_date: '2026-12-16T23:39:26Z'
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
- [ ] #3 A thread with at least 5000 transcript entries opens on the phone in the simulator within 2 seconds and scrolls to older pages without loading everything
- [ ] #4 Automated tests pass for desktop restart, simulated Mac sleep and wake, relay redeploy, a network switch and the app returning after an hour in the background
- [ ] #5 A load test shows the relay limits hold with 100 rooms in parallel on the plan it runs on, and the result is recorded
<!-- AC:END -->
