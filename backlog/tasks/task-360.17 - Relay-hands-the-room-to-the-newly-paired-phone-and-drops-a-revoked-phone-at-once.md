---
id: TASK-360.17
title: >-
  Relay hands the room to the newly paired phone and drops a revoked phone at
  once
status: To Do
assignee: []
created_date: '2026-12-15T14:59:08Z'
labels:
  - remote
  - relay
  - desktop
  - ios
dependencies:
  - TASK-360.6
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 477000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A room on the relay holds one desktop and one phone (user decision, 2026-12-14). The relay refuses a second phone with 4403, and the desktop cannot tell the relay to drop a phone. So a new phone cannot pair while the old phone's app keeps its socket open, and a revoked phone keeps the room's only phone slot until it disconnects.

The user decided (2026-12-15) on a full handover keyed to the one-time pairing secret, so that only the phone holding the QR code's secret can take over the room, and nobody else can kick the current phone. TASK-360.6 grew too large, so the user split this part out of it (2026-12-15). TASK-360.6 ships pairing, confirm, revoke and the relay URL in Settings without relay changes.

Design already explored and spiked by the TASK-360.6 designer (all spikes passed):
- **Phone id:** the phone's relay id is the first 16 bytes of SHA-256("pi-remote-phone-id-v1\n" + secret).
- **Relay messages:** the desktop sends `admit` (one phone id, at most 5 minutes, kept only in the desktop socket's attachment, so nothing is stored) and `drop` (closes that phone with a new close code, 4410 "dropped"). An admitted phone replaces the connected one, other ids are still refused, and `drop` closes only the matching phone.
- **Desktop bridge:** sends admit while the QR code is open and drop on Revoke, and warns "relay out of date" on a relay without these messages.
- **Phone core:** `crates/pi-remote-core` derives its id from the secret.

Rollout: deploy the relay first. It stays compatible with old desktops, which never send admit or drop. An old phone core with a random id still pairs when the room is free. Agents deploy the hosted relay through the Cloudflare MCP tools, never with `wrangler login` (user decision). Gate checks never deploy.

Needs: TASK-360.6. TASK-360.10 (TestFlight) and TASK-360.16 (App Attest, also a relay change) wait on this task.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.3, TASK-360.6, TASK-360.7, TASK-360.16
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 While the desktop's pairing QR code is open (at most 5 minutes), only the phone whose relay id is derived from that code's one-time secret is admitted, and it replaces a connected phone; any other phone id is still refused
- [ ] #2 Revoking the phone on the desktop closes that phone's relay socket at once with a distinct close code, and the relay stores nothing to do so
- [ ] #3 The phone core derives its relay id from the pairing secret, and an older phone core with a random id still pairs when no other phone is connected
- [ ] #4 A desktop connected to a relay without handover support shows that the relay is out of date and still pairs when the room is free; an old desktop keeps working with the new relay
- [ ] #5 Tests in the Workers runtime, cargo tests and Electron end-to-end tests cover every criterion above
- [ ] #6 The hosted relay is redeployed through the Cloudflare MCP tools and a live smoke run of admit, replace and drop against the hosted relay is recorded in the relay README
<!-- AC:END -->
