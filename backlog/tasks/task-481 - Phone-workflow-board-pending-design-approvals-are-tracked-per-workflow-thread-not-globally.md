---
id: TASK-481
title: >-
  Phone workflow board: pending design approvals are tracked per workflow
  thread, not globally
status: To Do
assignee: []
created_date: '2026-12-25T04:34:31Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 660000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #247 (change phone-side-panel-tabs). In crates/pi-remote-core/src/app.rs (around line 1375), the core checks pending design approvals globally. If the user taps Approve on workflow A and switches to workflow B while A's answers are still pending, B's board shows 'Approving...' and disables its approve button, although nothing was sent for B. Goal: keep the pending and error state per workflow thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Approving designs in one workflow thread does not show a pending or disabled approve button in another workflow thread
<!-- AC:END -->
