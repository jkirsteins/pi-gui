---
id: TASK-360.2
title: 'Shared remote protocol crate: one end-to-end encrypted, versioned channel'
status: Done
assignee: []
created_date: '2026-12-13T00:07:20Z'
updated_date: '2026-12-14T12:06:45Z'
labels:
  - remote
  - rust
dependencies:
  - TASK-360.1
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 422000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Desktop and phone must speak exactly one protocol, and the shared relay must never be able to read it. One Rust crate, used by the phone's Crux core and (through a Node addon) by the desktop, owns the message envelope, encryption, framing and version negotiation, so the two sides cannot drift and security-critical code exists once.

Needs from the foundation subtask: the Cargo workspace and its local check command. Provides to later subtasks: the pairing payload, handshake, encrypted framing, version negotiation and the generated TypeScript and Swift types. The desktop remote API and later feature subtasks add their payload fields to the envelope.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Two peers using the crate complete a first pairing with the one-time secret from a pairing payload, and later reconnect with their stored keys without the secret
- [ ] #2 A pairing secret is refused after one use or after it expires, and an unknown or revoked device key is refused by the desktop side
- [ ] #3 Tampered, replayed, reordered or wrongly keyed frames are refused and never delivered as messages
- [ ] #4 Peers agree on a protocol version during the handshake, and a peer outside the other's supported range gets a distinct incompatible-version result naming both ranges
- [ ] #5 The pairing payload has a stable text encoding that fits in a QR code, proven by a round-trip test
- [ ] #6 The message envelope (handshake, presence, state snapshot, state change, command, command result, push registration) is defined once in Rust, and TypeScript and Swift types are generated from it
- [ ] #7 All criteria above are covered by cargo test, and the crate README documents the protocol and threat model, including what the relay can and cannot see
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up as Spec task, OpenSpec change `remote-protocol-channel`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #136: https://github.com/jkirsteins/pi-gui/pull/136
<!-- SECTION:FINAL_SUMMARY:END -->
