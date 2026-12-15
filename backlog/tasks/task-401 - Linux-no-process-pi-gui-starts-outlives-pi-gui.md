---
id: TASK-401
title: 'Linux: no process pi-gui starts outlives pi-gui'
status: To Do
assignee: []
created_date: '2026-12-15T17:37:29Z'
labels:
  - desktop
  - runtime
  - linux
dependencies:
  - TASK-399
priority: medium
type: bug
ordinal: 486000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: follow-up of TASK-399, which makes sure no process pi-gui starts (directly or through agents, including ones that detach) outlives pi-gui on macOS. The user wants the same guarantee on Linux (AppImage), filed separately on 2026-12-15 because it needs its own mechanism and a Linux host to verify.

Candidate mechanisms: a systemd user scope / cgroup per pi-gui run (the kernel tracks every descendant; killing the cgroup ends them all), or PR_SET_CHILD_SUBREAPER on the main process so orphans reparent to pi-gui instead of init, plus a sweep at quit and next launch for the crash case. Reuse the behaviour and exceptions TASK-399 specified.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a normal quit, a crash or a kill of pi-gui on Linux, no process it started is still running
- [ ] #2 Apps pi-gui hands off on purpose, such as Open in editor, keep running after quit
<!-- AC:END -->
