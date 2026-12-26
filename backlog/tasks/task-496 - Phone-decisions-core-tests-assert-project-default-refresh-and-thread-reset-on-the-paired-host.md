---
id: TASK-496
title: >-
  Phone decisions core tests: assert project-default refresh and thread reset on
  the paired host
status: To Do
assignee: []
created_date: '2026-12-26T10:22:46Z'
labels:
  - ios
  - remote
  - testing
dependencies: []
priority: low
type: chore
ordinal: 685000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From review of PR #264 (TASK-473.5, retire phone demo mode). When tests/decisions.rs in crates/pi-remote-core moved from the demo to the paired test host, it stopped checking two things: that a successful project-default change refreshes the view, and that the outgoing thread decision reset is sent. The desktop tests cover computing defaults, but not how the phone handles the replies. Add these assertions with the paired host in tests/common.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A paired-host core test asserts that a project-default success refreshes the view
- [ ] #2 A paired-host core test asserts the outgoing thread decision reset command
<!-- AC:END -->
