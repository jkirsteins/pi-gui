---
id: TASK-489
title: >-
  iOS test script: kill test checks the next run finishes within 10 s of the
  killed run's build ending
status: To Do
assignee: []
created_date: '2026-12-26T08:06:52Z'
labels: []
dependencies: []
priority: low
type: task
ordinal: 678000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Closed by the user as a review finding on PR #247 (change phone-side-panel-tabs, review fix round 2). In apps/ios/scripts/ios.test.mjs (around line 207), the killed-run case of the test 'parallel test runs of one worktree take turns and a simulator that does not answer is replaced' asserts only the order start,end,start,end. The scenario also promises that the next run finishes within 10 s after the killed run's xcodebuild ends, but that timing assertion was lost in the round 2 rewrite. The reviewer proved it: an 11 s post-build delay in a scratch copy still passed. Fix: compare the successor's exit time with the old build's end timestamp. Mutation check: add an 11 s delay after the old build ends; the test must fail.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The killed-run case fails when the next run finishes more than 10 s after the killed run's build ends
<!-- AC:END -->
