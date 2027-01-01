---
id: TASK-563.6
title: The server installs, updates and runs as a service on Linux and macOS
status: To Do
assignee: []
created_date: '2026-12-31T10:13:29Z'
updated_date: '2027-01-01T18:17:36Z'
labels:
  - server
  - linux
  - macos
dependencies:
  - TASK-563.1
references:
  - backlog/tasks/task-401 - Linux-no-process-pi-gui-starts-outlives-pi-gui.md
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 798000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: a server must start the host by itself after a reboot, start it again after a crash, keep logs, and update, all without a desktop app or a screen. The user chose Linux and macOS (2026-12-31): Linux for an always-on cloud or home server, and a Mac (for example a Mac mini) for work that needs Xcode.

No process the host starts may outlive it. TASK-399 does this for the desktop app on macOS. TASK-401 (To Do) asks for the same on Linux and lists candidate mechanisms. A server needs it on both systems.

Per the user's naming rule (see epic TASK-563), service, binary and folder names are generic and carry no brand.

The feasibility study proposes (backlog doc-4, way A, pull request 6) a server package that ships its own Node, because pi runs in Node and Electron supplies Node today, plus systemd and launchd service files. The study says it can be built in parallel with TASK-563.1 and TASK-563.13. It waits on TASK-563.1 here, because its checks need that task's start command.

Needs TASK-563.1: the host must run on the server.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A server build is made from a clean checkout of the repository with one documented command
- [ ] #2 One documented command installs the server on Linux (x64 and arm64) and on an Apple silicon Mac, and the host then starts by itself after a reboot
- [ ] #3 The host starts again by itself after a crash, and its logs can be read on the server
- [ ] #4 One documented command updates the server to a newer build, and the paired phone reconnects without pairing again
- [ ] #5 After the service stops, crashes or is killed, no process the host started is still running, on Linux and on macOS
- [ ] #6 The server docs describe install, update, logs and uninstall, and uninstall leaves the user's projects in place
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2027-01-01, from the design discussion in backlog doc-6 (sections 7 and 10): TASK-584.4 proposes a server that is stopped, moved to a larger or smaller machine and started again. Not confirmed by the user. It needs the host's keys, paired devices, sign-ins and threads to live in the data folder and not to be tied to one machine.
<!-- SECTION:NOTES:END -->
