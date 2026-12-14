---
id: TASK-375
title: >-
  Protocol crate: cap the receive buffer before allocating for an oversized
  frame
status: To Do
assignee: []
created_date: '2026-12-14T11:26:16Z'
labels:
  - remote
  - rust
  - security
dependencies: []
priority: low
type: task
ordinal: 455000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
crates/pi-remote-protocol/src/session.rs:62 allocates a plaintext buffer of the full untrusted frame length before snow rejects lengths over 65535. Refuse frames above the Noise maximum before allocating, so temporary memory does not scale with input the protocol cannot accept. Found in the review of PR #136 (TASK-360.2, OpenSpec change remote-protocol-channel), crate crates/pi-remote-protocol. Related tasks: TASK-360.2, TASK-360.13.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A frame longer than 65535 bytes is refused without allocating a buffer of its length, proven by a test
<!-- AC:END -->
