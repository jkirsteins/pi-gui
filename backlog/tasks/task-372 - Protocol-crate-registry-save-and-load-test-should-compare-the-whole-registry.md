---
id: TASK-372
title: 'Protocol crate: registry save and load test should compare the whole registry'
status: To Do
assignee: []
created_date: '2026-12-14T11:26:10Z'
labels:
  - remote
  - rust
dependencies: []
priority: low
type: task
ordinal: 452000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
crates/pi-remote-protocol/tests/pairing.rs:84 does not assert that the loaded registry equals the saved one, as task 4.4 of the change described. Adding #[serde(skip)] to the known-keys field still passed. Assert full equality after the JSON round trip so known keys are proven to persist. Found in the review of PR #136 (TASK-360.2, OpenSpec change remote-protocol-channel), crate crates/pi-remote-protocol. Related tasks: TASK-360.2, TASK-360.13.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The registry save and load test fails if any registry field (known, revoked or pending) is lost in the JSON round trip
<!-- AC:END -->
