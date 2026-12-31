---
id: TASK-360.46
title: 'iOS thread screen: connection banner covers the top of the transcript'
status: Done
assignee: []
created_date: '2026-12-18T09:26:25Z'
updated_date: '2026-12-18T17:10:45Z'
labels: []
dependencies: []
parent_task_id: TASK-360
priority: medium
type: bug
ordinal: 587000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On the iOS thread screen (apps/ios/Pi/Views/ThreadScreen.swift, banner added in RootView.swift via .safeAreaInset(edge: .top) { banner } with BannerBar.swift), the connection banner (for example "Demo / No desktop is connected." in demo mode) overlays the top of the transcript, about y 124-160 on an iPhone 18 Pro simulator. The first transcript item is partly hidden and cannot be tapped there, and drags that start on the banner do not scroll the transcript. PR #195 (TASK-360.45) UI tests work around it by starting drags at 0.45 of the transcript height and dragging option rows below y 180 before tapping.

Goal: the banner takes its own space; the transcript starts below it, so the first item is fully visible and tappable, with and without the keyboard.

Rules: SwiftUI layout only, client logic stays in crates/pi-remote-core. pnpm check:ios guardrails. One focused UI test per scenario via node apps/ios/scripts/ios.mjs test --only. Out of scope: anything else on the thread screen.

Related tasks: TASK-360.45 (PR #195, also edits ThreadScreen.swift; its drag workarounds could be removed afterwards).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the connection banner showing, the first transcript item on the thread screen is fully visible below the banner and tappable, with and without the keyboard open
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: ios-banner-transcript-overlap
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #199: https://github.com/jkirsteins/pi-gui/pull/199
<!-- SECTION:FINAL_SUMMARY:END -->
