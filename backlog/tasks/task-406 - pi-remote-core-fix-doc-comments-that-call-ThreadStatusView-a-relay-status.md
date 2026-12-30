---
id: TASK-406
title: 'pi-remote-core: fix doc comments that call ThreadStatusView a relay status'
status: To Do
assignee: []
created_date: '2026-12-16T08:02:28Z'
labels:
  - ios
  - remote
dependencies: []
priority: low
type: docs
ordinal: 497000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #162 (TASK-360.20, OpenSpec change ios-rust-guardrails) as a NOTE, outside that change's blocking bar.

The doc comments at `crates/pi-remote-core/src/view.rs:92` and `:154` describe `ThreadStatusView` as the relay's status. It is the thread's run state. Doc comments flow into the generated TS and Swift protocol files, so regenerate them after the fix.

Related tasks: TASK-360.20
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The doc comments of ThreadStatusView and its uses describe the thread's run state, and the generated TS and Swift files are regenerated
<!-- AC:END -->
