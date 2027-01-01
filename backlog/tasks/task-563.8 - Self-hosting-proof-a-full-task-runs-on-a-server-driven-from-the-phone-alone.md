---
id: TASK-563.8
title: 'Self-hosting proof: a full task runs on a server, driven from the phone alone'
status: To Do
assignee: []
created_date: '2026-12-31T10:13:33Z'
updated_date: '2027-01-01T19:19:13Z'
labels:
  - server
  - remote
dependencies:
  - TASK-563.2
  - TASK-563.3
  - TASK-563.4
  - TASK-563.5
  - TASK-563.6
  - TASK-563.7
  - TASK-563.9
parent_task_id: TASK-563
priority: medium
type: task
ordinal: 800000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the goal of epic TASK-563 in the user's words is "a server that runs my workers and I control with a phone". This task proves it with real work, as TASK-360.15 does for the desktop.

Read the confirmed decisions in TASK-563 before starting.

The user provides the servers for this proof: a Linux machine or VM, and a Mac.

Needs every other subtask of TASK-563.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A fresh Linux server was installed and paired in its terminal, its setup was finished on the phone, and a real task ran from discuss to merged pull request with every user action taken on the phone, while the user's Mac was off or asleep
- [ ] #2 A lifecycle task ran the same way on a Mac server with no desktop app window open
- [ ] #3 After a reboot of each server, the host came back by itself and the phone reconnected without pairing again
- [ ] #4 Every gap found during the proof is fixed or filed as a backlog task
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2027-01-01, the user's words in the design discussion behind epic TASK-584 (backlog doc-6, section 17): "I think I'd love to be able to work on pi-gui itself from the phone, directly on the server, so the first step could be just a regular server-is-host shape." So this proof is milestone 1 of that path, and pi-gui itself is the project to prove it on. These pi-gui checks run on Linux today, in fork CI: pnpm check, the lifecycle tests, the spec validation, the Rust checks and the iOS lint. iOS builds and UI tests need a Mac, and the desktop's Electron tests were not checked on a Linux server. Pick a task for the proof whose checks run on Linux.
<!-- SECTION:NOTES:END -->
