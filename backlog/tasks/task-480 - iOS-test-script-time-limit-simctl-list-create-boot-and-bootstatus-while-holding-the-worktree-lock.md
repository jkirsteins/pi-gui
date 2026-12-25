---
id: TASK-480
title: >-
  iOS test script: time-limit simctl list, create, boot and bootstatus while
  holding the worktree lock
status: To Do
assignee: []
created_date: '2026-12-25T04:34:08Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 659000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #247 (change phone-side-panel-tabs). In apps/ios/scripts/ios.mjs (around line 643), `simctl list`, `create`, `boot` and `bootstatus` can still hang while the run holds the per-worktree test lock (target/ios-test.lock), including during simulator replacement. PR #247 added 60 s limits only to the reset calls (terminate/uninstall). A hang there blocks every later iOS test run of the worktree. Goal: give these calls time limits too, with a clear failure message.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A simctl list, create, boot or bootstatus call that does not answer ends the run with a clear error within a bounded time and releases the lock
<!-- AC:END -->
