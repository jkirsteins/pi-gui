---
id: TASK-474
title: 'iOS failed-step row: use a SwiftUI Button instead of a tap gesture'
status: To Do
assignee: []
created_date: '2026-12-24T16:32:50Z'
labels: []
dependencies: []
priority: low
type: enhancement
ordinal: 652000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #241 (OpenSpec change disk-space-pause, Decision 11). apps/ios/Pi/Views/ToolGroupView.swift makes a failed setup step tappable with a tap gesture plus an accessibility trait, while the design asked for a SwiftUI Button only on failed rows with an error. No assistive-activation defect was shown, but a Button gives VoiceOver and keyboard activation for free.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A failed step row with an error is a SwiftUI Button that opens the failed-step-detail sheet; rows without an error are not buttons
<!-- AC:END -->
