---
id: TASK-360.6
title: 'Desktop Settings: pair, approve and revoke the phone'
status: To Do
assignee: []
created_date: '2026-12-13T00:07:30Z'
updated_date: '2026-12-14T23:34:16Z'
labels:
  - remote
  - desktop
dependencies:
  - TASK-360.4
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 426000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A phone that can send prompts to agents can run code on the user's machine, so users need an explicit, revocable way to allow it, and it must be off unless they turn it on. App Store users share the hosted relay by default; self-hosters need to point the desktop at their own.

Needs: the desktop bridge and the protocol crate's pairing payload.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Settings has a Phone access section with an on/off switch that is off for new and existing users
- [ ] #2 Pair a phone shows a QR code with the pairing payload and its expiry, and the code stops working after one use or after 5 minutes
- [ ] #3 A phone that completes pairing appears in a desktop confirmation prompt with its name, and gets access only after the user confirms
- [ ] #4 Settings shows the paired phone with name, pairing date and last seen, and Revoke cuts it off at once and for good
- [ ] #5 Pairing a new phone, once confirmed, replaces and revokes the previously paired phone, and the confirmation prompt says so
- [ ] #6 The relay URL defaults to the hosted relay and can be changed to a self-hosted one, and an unreachable relay shows an error in the section
- [ ] #7 Paired phones persist across restarts through the app's validated atomic persistence, and a corrupt file is never overwritten
- [ ] #8 Electron end-to-end tests cover every criterion above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-14: a desktop pairs with exactly one phone. A room holds at most one desktop and one phone, and pairing a new phone replaces and revokes the old one.

Decided by the user on 2026-12-15: TASK-360.4 (desktop bridge) adds a minimal Settings "Phone access" row. It has the on/off switch (off by default for new and existing users), one status line (Off / Connecting / Connected to relay / Reconnecting / Stopped unexpectedly) and a stored relay URL setting that defaults to wss://pi-relay.kirsteins.me, with no editing UI. This task grows that row into the full section (pairing QR, confirm/revoke the phone, relay URL editing and errors), so it builds on it rather than building the switch again. Acceptance criterion #1 is mostly delivered by TASK-360.4; this task keeps it covered by its end-to-end tests.
<!-- SECTION:NOTES:END -->
