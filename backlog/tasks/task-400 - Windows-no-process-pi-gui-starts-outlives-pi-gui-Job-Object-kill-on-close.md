---
id: TASK-400
title: 'Windows: no process pi-gui starts outlives pi-gui (Job Object kill-on-close)'
status: To Do
assignee: []
created_date: '2026-12-15T17:37:27Z'
labels:
  - desktop
  - runtime
  - windows
dependencies:
  - TASK-399
priority: medium
type: bug
ordinal: 485000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: follow-up of TASK-399, which makes sure no process pi-gui starts (directly or through agents, including ones that detach) outlives pi-gui on macOS. The user wants the same guarantee on Windows, filed separately on 2026-12-15 because it needs its own native code and a Windows host to verify (see the testing-windows-desktop skill).

Windows has a true OS-enforced mechanism: put pi-gui's process tree in a Job Object with JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, so the OS ends every process in the job when pi-gui exits, even after a crash. Processes that break away from the job (CREATE_BREAKAWAY_FROM_JOB) and intentional hand-offs such as Open in editor need a decision. Reuse the behaviour and exceptions TASK-399 specified.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a normal quit, a crash or a kill of pi-gui on Windows, no process it started is still running
- [ ] #2 Apps pi-gui hands off on purpose, such as Open in editor, keep running after quit
<!-- AC:END -->
