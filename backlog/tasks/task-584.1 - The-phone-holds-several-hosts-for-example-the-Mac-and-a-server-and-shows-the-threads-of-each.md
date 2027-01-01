---
id: TASK-584.1
title: >-
  The phone holds several hosts, for example the Mac and a server, and shows the
  threads of each
status: To Do
assignee: []
created_date: '2027-01-01T18:17:06Z'
labels:
  - remote
  - ios
dependencies:
  - TASK-563.2
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
  - docs/remote-architecture.md
parent_task_id: TASK-584
priority: medium
type: feature
ordinal: 837000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "I can work while at the laptops and while out and about, and sometimes I need the laptop due to its macOS and sometimes I don't." Today a phone holds one pairing (TASK-360 note, 2026-12-14), and pairing it with a server replaces its desktop pairing (TASK-563.2). The user would have to choose between the Mac and the server each time they pair.

Proposal, not confirmed by the user (backlog doc-6, sections 3 and 5): the phone keeps a list of paired hosts. It holds one connection per host, each to that host's own relay room, so the relay needs no change for this. The thread list is grouped by host. Each host has its own connection state. A push notification names its host, and a tap opens the thread there.

Open for the designer: one list with every host or a host switcher (a decision for the user, TASK-584), and how many hosts stay connected at once on a phone.

Read TASK-584 and doc-6 before starting.

Needs TASK-563.2 (a second kind of host to pair with).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The phone pairs with a second host without losing the first, and lists each host by name with its own connection state
- [ ] #2 The thread list shows the threads of every paired host, grouped by host, and a thread that needs the user is marked whichever host it is on
- [ ] #3 A push notification from any paired host opens that thread on the right host
- [ ] #4 New thread on the phone asks which host when more than one is paired and online
- [ ] #5 Unpairing or revoking one host leaves the other pairings working
- [ ] #6 A phone that is paired with one host behaves as before
- [ ] #7 Focused core tests and iOS UI tests cover two hosts, one of them offline
<!-- AC:END -->
