---
id: TASK-563.2
title: >-
  The phone pairs with a server from the server's terminal and controls it like
  the desktop
status: To Do
assignee: []
created_date: '2026-12-31T10:13:03Z'
labels:
  - server
  - remote
  - ios
dependencies:
  - TASK-563.1
documentation:
  - docs/remote-architecture.md
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 794000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: today the user pairs the phone by scanning a QR code in desktop Settings, and allows or revokes the phone there (TASK-360.6, TASK-360.18). A server has no screen, so pairing, allowing and revoking must work from a terminal on the server, for example over SSH (a proposal in epic TASK-563). After pairing, the goal in the user's words is "a server that runs my workers and I control with a phone", so what the phone does with the desktop must work with the server.

Today a desktop pairs with exactly one phone, and a phone holds one pairing (TASK-360 note, 2026-12-14). Pairing the phone with a server replaces its desktop pairing. One phone switching between several hosts is out of scope for TASK-563.

Some code the phone relies on is macOS-only today, for example the large-image path in apps/desktop/electron/remote/phone-images.ts. Check every phone feature against a Linux server.

Needs TASK-563.1: the host must run on the server.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A command in the server's terminal shows a pairing QR code, and the phone pairs by scanning it
- [ ] #2 Only a phone the user allows can connect; the terminal lists the paired phone, and revoking it there cuts it off at once
- [ ] #3 A pairing code expires, and is cancelled when the command that showed it ends, like the desktop's pairing panel
- [ ] #4 The phone shows the server by its name, with the same connection banner it shows for a desktop (online, offline, reconnecting), and gets push notifications from the server
- [ ] #5 Every phone feature that works with the desktop works with a Linux and with a macOS server, or the phone says plainly that the server does not offer it
- [ ] #6 Focused tests cover pairing, allowing, revoking and expiry from the terminal, and the server docs describe pairing
<!-- AC:END -->
