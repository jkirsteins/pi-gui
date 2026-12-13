---
id: TASK-360.6
title: 'Desktop Settings: pair, approve and revoke phones'
status: To Do
assignee: []
created_date: '2026-12-13T00:07:30Z'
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
- [ ] #4 Settings lists paired phones with name, pairing date and last seen, and Revoke cuts a phone off at once and for good
- [ ] #5 The relay URL defaults to the hosted relay and can be changed to a self-hosted one, and an unreachable relay shows an error in the section
- [ ] #6 Paired phones persist across restarts through the app's validated atomic persistence, and a corrupt file is never overwritten
- [ ] #7 Electron end-to-end tests cover every criterion above
<!-- AC:END -->
