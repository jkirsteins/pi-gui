---
id: TASK-584.3
title: >-
  Each host shows what it offers, and the user picks the host when starting a
  thread
status: To Do
assignee: []
created_date: '2027-01-01T18:17:09Z'
labels:
  - remote
  - server
dependencies:
  - TASK-584.1
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
parent_task_id: TASK-584
priority: medium
type: feature
ordinal: 839000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "sometimes I need the laptop due to its macOS and sometimes I don't. Laptop is frequently overloaded and a server could be better for task parallelization when I don't need macOS." With several hosts, the user must know where a piece of work can run and where there is room for it. Today the only help is that a macOS-only check fails with a message on a Linux server (TASK-563.5).

Proposal, not confirmed by the user (backlog doc-6, sections 4 and 5): each host reports plain facts, and the user picks. No automatic placement: it pays off with many machines and many users, not with two or three machines and one user. A project is on a host or it is not, and New thread offers the hosts that have it. The turn cap and the load pause (TASK-187) should follow the machine's size, so that a large server runs more at once than the laptop.

Open for the designer: how the same repository on two hosts is recognised, for example by its git remote URL.

Read TASK-584 and doc-6 before starting.

Needs TASK-584.1 (a client that knows more than one host).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each paired host reports its operating system, whether it can build and test for iOS, its cores and memory, and how busy it is, and the phone and the desktop app show this for each host
- [ ] #2 New thread shows which hosts have the chosen project, and the user picks one
- [ ] #3 A host with no free turn slot, or paused for load, is marked before the user picks it
- [ ] #4 The limit on turns that run at once can differ per host, and a large server can run more than the default
- [ ] #5 Focused tests cover the report and the picker with two fake hosts
<!-- AC:END -->
