---
id: TASK-563.4
title: >-
  Projects can be added to and removed from a server in its terminal or on the
  paired phone
status: To Do
assignee: []
created_date: '2026-12-31T10:13:26Z'
updated_date: '2026-12-31T10:25:44Z'
labels:
  - server
dependencies:
  - TASK-563.1
  - TASK-563.2
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 796000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: on the desktop the user adds a project with the folder picker, or with New project, also from the phone. A server has no folder picker, and its projects are usually git clones made in the server's terminal. The user decided (epic TASK-563, decision 3, 2026-12-31) that setup can happen in the terminal or on the paired phone, and the first project is part of setting up a server.

Context found on 2026-12-31: the phone's New project (TASK-347.4) creates a new project in a folder picked from suggested base folders: the remembered default, recent base folders and the parent folders of existing projects. The phone cannot browse the host's disk or add a folder that already exists. A fresh server may have no folder to suggest.

Cloning a project from a git URL is out of scope for epic TASK-563 (a possible later task). Until then, an existing repository reaches the server through the terminal.

Needs TASK-563.1 (the host on the server) and TASK-563.2 (the phone paired with the server).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the server's terminal, the user adds a project from a folder already on the server, and it shows on the phone with its threads
- [ ] #2 On a server with no projects yet, the phone's New project offers a folder on the server and creates the project there
- [ ] #3 New threads and lifecycle tasks start in projects added either way, also in a new worktree
- [ ] #4 Removing a project in the terminal or on the phone works like on the desktop and leaves its files in place
- [ ] #5 Focused tests cover adding and removing a project both ways, and the server docs describe them
<!-- AC:END -->
