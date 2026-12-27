---
id: TASK-509
title: 'Phone cold launch: first SwiftUI render blocks the main thread for seconds'
status: To Do
assignee: []
created_date: '2026-12-27T07:25:21Z'
labels:
  - ios
  - performance
dependencies: []
priority: medium
type: bug
ordinal: 715000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while fixing review round 2 of "Phone glass UI and Settings" (PR #260, change ios-glass-ui-and-settings).

On a cold launch (debug build, heavily loaded Mac), `sample <pid> 8` taken 4 s after launch showed the main thread 100% busy (3381 of 3381 samples) in the first SwiftUI render: `_UIHostingView.layoutSubviews` -> `ViewGraphRootValueUpdater.render`.
- About 2950 samples are `swift_conformsToProtocol...` lookups, which is debug-build protocol-conformance scanning on the first layout.
- About 100 samples come from `AttachMenu.body`, which calls `UIImagePickerController.isSourceTypeAvailable` on every body run and loads MobileGestalt on the main thread.

Impact: the app can feel frozen on a cold launch. The notification e2e test ("a notification tap opens its thread from the background and from a cold launch") sometimes fails with XCTest's fixed "process main thread busy for 30.0s".

Ideas: cache `isSourceTypeAvailable` outside `body`. Measure the cold first-render time in a release build to see how much is debug-only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 AttachMenu no longer calls UIImagePickerController.isSourceTypeAvailable inside body
- [ ] #2 The cold-launch first-render main-thread time is measured in a release build and recorded in the task
<!-- AC:END -->
