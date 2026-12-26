---
id: TASK-360.14
title: iOS app released on the App Store
status: In Progress
assignee: []
created_date: '2026-12-13T00:07:50Z'
updated_date: '2026-12-26T16:00:45Z'
labels:
  - remote
  - ios
dependencies:
  - TASK-360.13
  - TASK-360.54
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

Decided by the user on 2026-12-16: the app declares ITSAppUsesNonExemptEncryption = false, like the user's other shipped apps. Encryption declaration 76f822d9-7101-4c1a-a5a8-ca120617619a is unused. Do not reopen the encryption or French-store question with the user; acceptance criterion #4 (export-compliance answers documented and set in the build) is met by documenting this setting.

Decided by the user on 2026-12-17, for every future task in this epic: no end-to-end tests. Scenario checks are only focused tests on what the task changed: cargo tests, desktop unit tests, and Workers-runtime tests for the relay. No Electron e2e runs, no iOS simulator UI tests, no real-desktop or live-relay runs, and no screenshot checks. iOS visual work is checked by the user on the TestFlight build that every push to `jk` produces. If an existing e2e test fails, it is handled separately, not inside the task. Leads decline any design that needs an e2e check.

From TASK-360.33 (2026-12-17): merman, the Rust Mermaid renderer in the phone core, adds about 21 MB to the core library on iPhone (3.3 -> 24.5 MB; about +9 MB compressed) with the repository's current release settings. Adding LTO and opt-level for size on dependencies brought it to about +17 MB (+7 MB compressed), at the cost of slower release builds of the core and the desktop addon, which share the workspace profile. Before release, decide on size tuning: LTO, a size profile for the iOS target only, or trimming merman features or diagram types.

Decided by the user on 2026-12-23: "This task ends when we're ready to submit but I will submit and deal with follow up manually." Criterion #5 becomes: everything is uploaded to App Store Connect and ready to submit, with App Review notes explaining demo mode. The user submits by hand and handles App Review. Also decided: app name PadPi (store name and home screen label); the desktop pi-gui icon stays; the App Store text is drafted by the designer and approved by the user on the design card; the privacy and support pages go on a generic host under kirsteins.me; no size tuning (TASK-360.51).

OpenSpec change: ios-app-store-ready. Scope decided 2026-12-23: name PadPi (existing ASC record, no rename), home screen label PadPi, desktop icon kept; pages on a generic kirsteins.me host; task ends when ready to submit, the user submits and handles App Review by hand; no core size tuning (TASK-360.51).

2026-12-26: demo mode is retired (TASK-473.5, user decision). Criteria #2 (screenshots from demo mode) and #5 (App Review notes explain demo mode) no longer fit. The user's App Review plan is TASK-360.54: a public desktop download, a demo video and a hosted paired desktop with a review pairing code. This task now waits on TASK-360.54. Screenshots need another source, for example a paired test desktop.
<!-- SECTION:NOTES:END -->
