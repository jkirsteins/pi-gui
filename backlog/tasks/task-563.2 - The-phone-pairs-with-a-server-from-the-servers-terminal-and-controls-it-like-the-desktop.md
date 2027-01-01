---
id: TASK-563.2
title: >-
  The phone pairs with a server from the server's terminal and controls it like
  the desktop
status: To Do
assignee: []
created_date: '2026-12-31T10:13:03Z'
updated_date: '2027-01-01T18:17:25Z'
labels:
  - server
  - remote
  - ios
dependencies:
  - TASK-563.1
  - TASK-563.13
documentation:
  - docs/remote-architecture.md
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 794000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: today the user pairs the phone by scanning a QR code in desktop Settings, and allows or revokes the phone there (TASK-360.6, TASK-360.18). A server has no screen, so pairing, allowing and revoking happen in the server's terminal, for example over SSH. Installing the server and pairing the phone are the only setup steps that need the terminal (epic TASK-563, decision 3): the phone then finishes setup (TASK-563.9). After pairing, the goal in the user's words is "a server that runs my workers and I control with a phone", so what the phone does with the desktop must work with the server.

Today a desktop pairs with exactly one phone, and a phone holds one pairing (TASK-360 note, 2026-12-14). Pairing the phone with a server replaces its desktop pairing. One phone switching between several hosts is out of scope for TASK-563.

TASK-563.13 makes the phone bridge itself run on Linux. Some other code the phone relies on is macOS-only today, for example the large-image path in apps/desktop/electron/remote/phone-images.ts. Check every phone feature against a Linux server.

Needs TASK-563.1 (the host on the server) and TASK-563.13 (the phone bridge on Linux).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A command in the server's terminal shows a pairing QR code, and the phone pairs by scanning it
- [ ] #2 A server with no model sign-ins and no projects yet can be paired
- [ ] #3 Only a phone the user allows can connect; the terminal lists the paired phone, and revoking it there cuts it off at once
- [ ] #4 A pairing code expires, and is cancelled when the command that showed it ends, like the desktop's pairing panel
- [ ] #5 The phone shows the server by its name, with the same connection banner it shows for a desktop (online, offline, reconnecting), and gets push notifications from the server
- [ ] #6 Every phone feature that works with the desktop works with a Linux and with a macOS server, or the phone says plainly that the server does not offer it
- [ ] #7 Focused tests cover pairing, allowing, revoking and expiry from the terminal, and the server docs describe pairing
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2027-01-01, from the design discussion in backlog doc-6 (section 10): epic TASK-584 proposes that a phone holds several hosts (TASK-584.1) and that a host has several clients (TASK-360.29, TASK-584.2). Not confirmed by the user. While building this task, do not add more code that relies on one pairing per phone or one phone per host.
<!-- SECTION:NOTES:END -->
