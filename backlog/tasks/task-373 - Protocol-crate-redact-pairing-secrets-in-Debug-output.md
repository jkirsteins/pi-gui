---
id: TASK-373
title: 'Protocol crate: redact pairing secrets in Debug output'
status: To Do
assignee: []
created_date: '2026-12-14T11:26:12Z'
labels:
  - remote
  - rust
  - security
dependencies: []
priority: low
type: task
ordinal: 453000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
crates/pi-remote-protocol/src/keys.rs:25 prints raw pairing secrets in Debug, also through PairingPayload and DeviceRegistry, and Hello prints the base64url secret. No logging path uses it yet, but the desktop bridge (TASK-360.4) may log these types. Redact secrets (and private key bytes) in Debug. Found in the review of PR #136 (TASK-360.2, OpenSpec change remote-protocol-channel), crate crates/pi-remote-protocol. Related tasks: TASK-360.2, TASK-360.13.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Debug output of the secret, payload, registry and Hello types never contains the secret bytes or their encodings, proven by a test
<!-- AC:END -->
