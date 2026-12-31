---
id: TASK-563.4
title: Projects can be added to and removed from a server without a folder picker
status: To Do
assignee: []
created_date: '2026-12-31T10:13:26Z'
labels:
  - server
dependencies:
  - TASK-563.1
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 796000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: on the desktop the user adds a project with the folder picker, or with the phone's New project flow. A server has no folder picker, and its projects are usually git clones made on the server.

Cloning a project from a git URL is out of scope for epic TASK-563 (a possible later task).

Needs TASK-563.1: the host must run on the server.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The user adds a project on the server from a folder already on it, without a screen, and the project shows on the phone with its threads
- [ ] #2 New threads and lifecycle tasks start in a project added this way, also in a new worktree
- [ ] #3 Removing a project on the server works like on the desktop and leaves its files in place
- [ ] #4 Focused tests cover adding and removing a project, and the server docs describe both
<!-- AC:END -->
