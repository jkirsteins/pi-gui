---
id: TASK-584.4
title: >-
  The server can be stopped, resized and started again, stops by itself when
  idle, and a client can start it
status: To Do
assignee: []
created_date: '2027-01-01T18:17:10Z'
labels:
  - server
  - remote
dependencies:
  - TASK-563.6
  - TASK-584.1
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
parent_task_id: TASK-584
priority: medium
type: feature
ordinal: 840000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "I have bursts when I work and in peak hours I could use a powerful server and in off days or off weeks I could scale it down." TASK-563.6 makes the server start after a reboot and update without pairing again. It does not cover a move to a larger or smaller machine, weeks of being off, or starting the server from the phone.

Proposal, not confirmed by the user (backlog doc-6, section 7):
- Up and down, not out: one machine that is stopped, resized and started. No fleet.
- Everything the host must keep is in its data folder on a disk that outlives the machine: threads, sign-ins, the host's keys and its paired devices.
- Stop when idle: with no running turn, no connected client and no scheduled task due for a set time, the host stops cleanly and then runs a command the user supplies, which powers the machine off.
- Start from a client: the client stores one start request per host, for example a call to the cloud provider, with its key in the device's keychain. The relay gets no cloud keys.

Facts to check first:
- The relay forgets a phone it has not seen for 30 days (apps/relay/README.md). Check what that does to a pairing when the server is off for weeks.
- Some providers bill a stopped machine in full and some only its disk (not checked).
- A small server that is always on may be cheaper than all of this. Measure what the bursts need before building the stop and start parts.

Decisions for the user: the cloud provider, and whether a small always-on server is acceptable instead.

Read TASK-584 and doc-6 before starting.

Needs TASK-563.6 (the server as a service) and TASK-584.1 (a client that shows a host's state).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After the server is stopped, moved to a larger or smaller machine with the same data disk, and started, its projects, threads, sign-ins and paired devices are there, and clients reconnect without pairing again
- [ ] #2 A clean stop ends running threads the way quitting the desktop app does, and clients show the host as stopped, not as lost
- [ ] #3 With the option on, a server with no running turn, no connected client and no scheduled task due stops itself after a set time, and the docs say how that powers the machine off
- [ ] #4 From the phone or the desktop app the user starts a stopped server with one action and sees it come online
- [ ] #5 A server that was off for longer than the relay's idle limit for a phone comes back with its pairings working
- [ ] #6 Clients show that scheduled tasks do not fire while a server is stopped
- [ ] #7 Focused tests cover stop, start on a copy of the data folder, and idle stop, and the server docs describe resizing
<!-- AC:END -->
