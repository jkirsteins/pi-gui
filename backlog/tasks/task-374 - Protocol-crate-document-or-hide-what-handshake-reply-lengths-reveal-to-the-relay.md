---
id: TASK-374
title: >-
  Protocol crate: document or hide what handshake reply lengths reveal to the
  relay
status: To Do
assignee: []
created_date: '2026-12-14T11:26:14Z'
labels:
  - remote
  - rust
  - security
dependencies: []
priority: low
type: task
ordinal: 454000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
crates/pi-remote-protocol/README.md:88 says the relay sees frame sizes but not how much that reveals. The v1 refused, accepted and incompatible handshake replies have different lengths (66, 91 and 112 bytes), so the relay can infer the handshake outcome without decrypting. Either pad replies to one length or document this in the threat model. Fits the threat model work of TASK-360.13. Found in the review of PR #136 (TASK-360.2, OpenSpec change remote-protocol-channel), crate crates/pi-remote-protocol. Related tasks: TASK-360.2, TASK-360.13.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Either all handshake replies have the same length, proven by a test, or the README threat model states that the relay can tell handshake outcomes apart by size
<!-- AC:END -->
