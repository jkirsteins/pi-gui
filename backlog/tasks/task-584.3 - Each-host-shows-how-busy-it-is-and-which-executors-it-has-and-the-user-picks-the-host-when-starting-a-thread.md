---
id: TASK-584.3
title: >-
  Each host shows how busy it is and which executors it has, and the user picks
  the host when starting a thread
status: To Do
assignee: []
created_date: '2027-01-01T18:17:09Z'
updated_date: '2027-01-01T19:19:40Z'
labels:
  - remote
  - server
dependencies:
  - TASK-584.1
  - TASK-584.7
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
parent_task_id: TASK-584
priority: low
type: feature
ordinal: 839000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "sometimes I need the laptop due to its macOS and sometimes I don't. Laptop is frequently overloaded and a server could be better for task parallelization when I don't need macOS." With two hosts and some executors, the user must see where a piece of work can run and where there is room.

This task shrank on 2027-01-01 (backlog doc-6, section 5): two hosts are a short list, and most of "what a machine offers" became executor labels (TASK-584.7). What is left: each host shows how busy it is and which executors it has, and the limit on turns follows the machine.

Proposal, not confirmed by the user: plain facts and a manual choice. No automatic placement.

Read TASK-584 and doc-6 (section 17 first) before starting. Milestone 4.

Needs TASK-584.1 (a client that knows more than one host) and TASK-584.7 (executors).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each paired host reports its operating system, its cores and memory, how busy it is and the executors it has with their labels, and the phone and the desktop app show this for each host
- [ ] #2 New thread shows which hosts have the chosen project, and the user picks one
- [ ] #3 A host with no free turn slot, or paused for load, is marked before the user picks it
- [ ] #4 The limit on turns that run at once can differ per host
- [ ] #5 Focused tests cover the report and the picker with two fake hosts
<!-- AC:END -->
