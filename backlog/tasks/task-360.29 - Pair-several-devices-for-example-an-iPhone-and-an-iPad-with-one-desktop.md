---
id: TASK-360.29
title: Pair several devices (for example an iPhone and an iPad) with one desktop
status: To Do
assignee: []
created_date: '2026-12-16T22:26:28Z'
updated_date: '2027-01-01T18:17:39Z'
labels:
  - remote
  - relay
  - desktop
  - ios
dependencies: []
parent_task_id: TASK-360
priority: low
type: feature
ordinal: 541000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user asked on 2026-12-16 for a follow-up: allow more than one device to be paired with, and connected to, one desktop. A typical case is an iPhone and an iPad (see TASK-360.28) both driving the same pi-gui.

For the MVP the user decided on 2026-12-14 that a desktop pairs with exactly one phone, and later choices build on that:
- **Relay (TASK-360.3, .16, .17):** a room holds one desktop socket and one phone socket, with no per-phone addressing. A second phone is refused (4403). The room stores exactly one App Attest key, so a new attestation replaces the old key at once and Decline locks the old phone out (user decision for TASK-360.16). Handover admits only the phone holding the pairing secret, and drop closes the one phone.
- **Desktop (TASK-360.6, .18):** Settings shows one paired phone, and pairing a new phone replaces and revokes the old one. `remote-phones.json` and the bridge (`crates/pi-remote-node`) model a single phone session.
- **Desktop remote API (TASK-360.5, .9):** the desktop serves one phone view. Card answers use first-answer-wins between the window and the phone.

What multiple devices needs, roughly:
- Relay: several phone sockets per room, with per-phone addressing on frames (the 8-byte phone id prefix dropped in TASK-360.3 or an equivalent, checked against the 65535-byte frame limit). Presence goes to every phone. Per-device App Attest keys and rate limits. Admit and drop per phone. A documented per-room device limit.
- Desktop: a list of paired devices with names, pairing dates and last seen, and Revoke per device. Pairing adds a device instead of replacing. One phone view per connected device, each with its own subscription and transcript paging, like separate windows.
- Cards and commands: first-answer-wins across the window and every device. The losers are told who answered.
- Phone core: unchanged where possible, since each device still talks to one desktop.
- Rollout: compatibility with relays, desktops and phone cores that only know one phone. Do not break paired users silently.

Not part of the running epic workflow. It fits after the App Store release (TASK-360.14) unless the user decides otherwise. TASK-360.28 (iPad layout) can ship before it, with an iPad replacing the iPhone.

Related tasks: TASK-360.3, TASK-360.5, TASK-360.6, TASK-360.9, TASK-360.16, TASK-360.17, TASK-360.18, TASK-360.28
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Two paired devices connect to the same desktop through the relay at the same time, and each follows threads, steers and answers cards
- [ ] #2 Desktop Settings lists every paired device with name, pairing date and last seen, pairing another device adds it rather than replacing, and Revoke cuts off only that device at once
- [ ] #3 The relay keeps a per-device App Attest key and rate limit, enforces a documented per-room device limit, and stores no frame contents
- [ ] #4 A card answered on one device or the desktop closes everywhere, and the other devices are told who answered
- [ ] #5 Desktops, relays and phone cores that support only one phone keep working with the new version or show a clear update message
- [ ] #6 Workers-runtime, cargo, Electron end-to-end and iOS UI tests cover every criterion above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2027-01-01, from the design discussion in backlog doc-6: TASK-584.2 proposes the desktop app as a client of a server host, which needs several clients on one host, so it depends on this task. Not confirmed by the user. Two points for this task if that goes ahead: a client may be a desktop app and not only a phone or tablet, and the relay's App Attest check has no answer yet for a client that is not an iOS app. The priority (low) was not changed: that is the user's call.
<!-- SECTION:NOTES:END -->
