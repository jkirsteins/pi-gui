---
id: TASK-484
title: Autonomous merge decision entry says 'Merged PR' before the merge happens
status: To Do
assignee: []
created_date: '2026-12-26T03:26:29Z'
labels:
  - lead-decisions
dependencies: []
priority: low
type: bug
ordinal: 666000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #256 (OpenSpec change lead-autonomous-decisions, task 'Lead autonomous decisions'). plugins/lifecycle/extensions/lifecycle.ts:786: the decision entry for an autonomous merge approval says `Merged PR` before the merge turn starts. If the later preflight blocks the merge, the transcript still claims the merge happened. It should say the merge was approved.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The autonomous merge decision entry says the merge was approved, not that it happened
<!-- AC:END -->
