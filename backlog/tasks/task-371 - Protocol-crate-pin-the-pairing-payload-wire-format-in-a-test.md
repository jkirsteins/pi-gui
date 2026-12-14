---
id: TASK-371
title: 'Protocol crate: pin the pairing payload wire format in a test'
status: To Do
assignee: []
created_date: '2026-12-14T11:26:06Z'
labels:
  - remote
  - rust
dependencies: []
priority: low
type: task
ordinal: 451000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The payload test in crates/pi-remote-protocol/tests/payload.rs:39 only checks the crate's encoder against its own decoder. A mutation from FORMAT = 1 to FORMAT = 2 still passed the round-trip check. Add a test with a fixed known payload string (golden vector) so a change to the QR wire format is caught. Found in the review of PR #136 (TASK-360.2, OpenSpec change remote-protocol-channel), crate crates/pi-remote-protocol. Related tasks: TASK-360.2, TASK-360.13.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test decodes a fixed, committed payload string and fails if the payload format byte or layout changes
<!-- AC:END -->
