---
id: TASK-360.14
title: iOS app released on the App Store
status: To Do
assignee: []
created_date: '2026-12-13T00:07:50Z'
updated_date: '2026-12-14T09:25:32Z'
labels:
  - remote
  - ios
dependencies:
  - TASK-360.13
parent_task_id: TASK-360
priority: medium
type: task
ordinal: 434000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Every pi-gui user should be able to install the companion app. App Review must be able to use it without a desktop, which is what the core's demo mode is for. The app uses end-to-end encryption, so export-compliance answers are needed.

Needs from the user: app name, icon approval, App Store text and the final submission approval. Needs: hardening done.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 App name, bundle id, icon and App Store text are chosen by the user and kept in the repository
- [ ] #2 Screenshots for the required device sizes are produced by an automated script from demo mode
- [ ] #3 Privacy policy and support pages are live on the pi-gui website, and the App Privacy answers match what app and relay actually collect
- [ ] #4 Export-compliance answers for the app's encryption are documented and set in the build
- [ ] #5 App Review notes explain the demo mode, and the app passes review and is live on the App Store
- [ ] #6 The desktop's Phone access section links to the App Store listing
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-14: the iOS app's bundle id is `me.kirsteins.pi` (team FN5YR78T7X). TASK-360.1 registers this App ID with Push. Never register temporary App IDs.
<!-- SECTION:NOTES:END -->
