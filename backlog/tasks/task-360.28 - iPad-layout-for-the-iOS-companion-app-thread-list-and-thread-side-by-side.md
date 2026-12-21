---
id: TASK-360.28
title: 'iPad layout for the iOS companion app: thread list and thread side by side'
status: Done
assignee: []
created_date: '2026-12-16T22:24:43Z'
updated_date: '2026-12-18T19:13:55Z'
labels:
  - ios
  - ipad
  - remote
dependencies:
  - TASK-360.11
parent_task_id: TASK-360
priority: low
type: feature
ordinal: 540000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user asked on 2026-12-16 for a follow-up: an iPadOS layout for the iOS companion app (PadPi, bundle id me.kirsteins.pi).

Today the app is built for iPhone. `apps/ios/project.yml` targets iOS 18 and sets no explicit device family. `Pi/Views/RootView.swift` uses a single `NavigationStack`: the thread list pushes one thread screen at a time. On an iPad that is a stretched phone layout.

What an iPad layout would give:
- The thread list (projects, status, stage badge, needs-you mark) in a sidebar, with the open thread's transcript and composer beside it (SwiftUI `NavigationSplitView`), collapsing to today's stack in compact width (Slide Over, narrow Split View).
- Cards and question content readable at full width: long approval tabs, markdown tables and highlighted code fit better on a wide screen.
- Landscape and multitasking sizes, hardware keyboard sends and shortcuts where cheap.

Constraints from the epic:
- Client logic stays in the Rust core (`crates/pi-remote-core`); this is SwiftUI layout work only, with no iPad-specific logic in the core.
- The iOS guardrails of TASK-360.20 apply (Swift 6 strict concurrency, warnings as errors, SwiftLint, swift-format).
- One phone per desktop: the room holds one phone socket, so an iPad pairs instead of the iPhone, not alongside it. Several devices per desktop stays out of scope unless the user decides otherwise.
- TASK-360.27 (Back button does not leave a thread screen in the simulator) touches the same navigation; fix or account for it here.

This is not part of the running epic workflow. It fits after TestFlight dogfooding (TASK-360.10), and before or with the App Store release (TASK-360.14) if iPad support should ship at launch: App Store screenshots and review then cover iPad too.

Related tasks: TASK-360.8, TASK-360.10, TASK-360.14, TASK-360.19, TASK-360.26, TASK-360.27
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On an iPad in regular width, the thread list shows as a sidebar next to the open thread's transcript, composer and card, and selecting a thread updates the detail without leaving the list
- [ ] #2 In compact width (iPhone, Slide Over, narrow Split View) the app keeps today's push navigation
- [ ] #3 The app runs in portrait and landscape on iPad and adapts when the window is resized in multitasking
- [ ] #4 The app builds and the iOS guardrails pass (`pnpm check:ios`); the user checks the result on the TestFlight build that every push to `jk` produces. No simulator UI tests, end-to-end runs or screenshot checks
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added to the epic workflow by the user on 2026-12-17. It waits on TASK-360.11, because both change the iOS navigation. Hardening (TASK-360.13) waits on it, so the App Store release ships with iPad support. It also fixes TASK-360.27 (the Back button does not leave a thread screen), because it rebuilds the same navigation.

TASK-360.31 (iOS polish to desktop quality) lands before this task through TASK-360.11. Build the iPad layout on its navigation and design tokens.

Decided by the user on 2026-12-17, for every future task in this epic: no end-to-end tests. Scenario checks are only focused tests on what the task changed: cargo tests, desktop unit tests, and Workers-runtime tests for the relay. No Electron e2e runs, no iOS simulator UI tests, no real-desktop or live-relay runs, and no screenshot checks. iOS visual work is checked by the user on the TestFlight build that every push to `jk` produces. If an existing e2e test fails, it is handled separately, not inside the task. Leads decline any design that needs an e2e check.

OpenSpec change: ios-ipad-split-layout
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #196: https://github.com/jkirsteins/pi-gui/pull/196
<!-- SECTION:FINAL_SUMMARY:END -->
