---
id: TASK-493
title: 'iOS UI tests: remove dead helpers left after demo removal'
status: To Do
assignee: []
created_date: '2026-12-26T08:47:54Z'
labels:
  - ios
  - testing
dependencies: []
priority: low
type: chore
ordinal: 682000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From review of PR #264 (TASK-473.5, retire phone demo mode). apps/ios/PiUITests/LayoutTests.swift:10: the screen walk always passes nil for top chrome, and tooSmall no longer uses its Screen argument. apps/ios/PiUITests/Support.swift:20: waitForSelected has no callers left. Remove the dead arguments and helpers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 LayoutTests has no unused top-chrome or Screen arguments, and Support.swift has no unused waitForSelected
<!-- AC:END -->
