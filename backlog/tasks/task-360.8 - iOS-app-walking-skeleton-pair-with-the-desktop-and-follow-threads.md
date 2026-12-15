---
id: TASK-360.8
title: 'iOS app walking skeleton: pair with the desktop and follow threads'
status: In Progress
assignee: []
created_date: '2026-12-13T00:07:34Z'
updated_date: '2026-12-15T17:49:32Z'
labels:
  - remote
  - ios
dependencies:
  - TASK-360.7
  - TASK-360.5
  - TASK-360.6
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 428000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The first native app that draws the Rust core: the smallest app that is already useful (pair, see threads, read and steer them). SwiftUI only; no business logic in Swift.

Needs: the Crux core, the relay, and the desktop remote API and pairing UI for the end-to-end test.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A SwiftUI app in the repository builds from the command line for the iOS simulator, including the Rust core and its Swift bindings, and its tests run from the command line
- [ ] #2 The user pairs by scanning the desktop's QR code with the camera or by pasting the payload, and credentials are kept in the Keychain
- [ ] #3 A banner shows online, desktop offline, reconnecting, incompatible version or revoked, and the app reconnects by itself when the desktop comes back
- [ ] #4 The thread list groups threads by project with status, stage badge and needs-you mark
- [ ] #5 An opened thread shows the live transcript with markdown and collapsed tool calls, and lets the user send, steer or queue, and stop
- [ ] #6 Try demo runs the app against the core's demo host without pairing
- [ ] #7 UI tests cover these flows against the demo host, and one end-to-end test runs the simulator app against a local relay and a test desktop
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-14: the iOS app's bundle id is `me.kirsteins.pi` (team FN5YR78T7X). TASK-360.1 registers this App ID with Push. Never register temporary App IDs.

OpenSpec change: ios-app-walking-skeleton
<!-- SECTION:NOTES:END -->
