---
id: TASK-563.5
title: Lifecycle tasks, epic workflows and scheduled tasks run on a server
status: To Do
assignee: []
created_date: '2026-12-31T10:13:28Z'
updated_date: '2026-12-31T14:59:09Z'
labels:
  - server
  - lifecycle
dependencies:
  - TASK-563.1
  - TASK-563.3
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 797000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's goal is "a server that runs my workers". Workers are the lifecycle's task leads, designers, implementers, reviewers and babysitters, plus epic workflows and scheduled tasks. On the desktop they rely on tools the app bundles (Backlog.md, OpenSpec, the bundled MCP servers and skills, plugins/lifecycle), on git worktrees, and on GitHub for pull requests, CI and the merge queue. Today the bundled tools ship as macOS builds inside the app. All of it must work on a Linux and on a macOS server (user decision, 2026-12-31).

A Linux server cannot run Mac-only checks: iOS builds and UI tests, and macOS-only desktop tests. A task that needs one must fail plainly there, not hang.

The feasibility study (TASK-442.1) did not run orchestration, epic workflows, scheduled tasks or the MCP process without Electron: it stubbed them (backlog doc-4). The bundled MCP servers and tools need Node on the server, which Electron supplies today (doc-5, section 4).

Needs TASK-563.1 (the host on the server) and TASK-563.3 (GitHub access for pull requests).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On a Linux and on a macOS server, a lifecycle task goes through every stage with its workers, from discuss to merged pull request
- [ ] #2 An epic workflow on the server starts each subtask lead once the subtasks it waits on are merged
- [ ] #3 Scheduled tasks fire on the server with no desktop app open
- [ ] #4 The merge queue merges a task's pull request on the server after the user approves it
- [ ] #5 A check that needs macOS fails on a Linux server with a message that says so
- [ ] #6 Focused tests cover the bundled tools on both platforms, and the server docs list what a server needs installed, such as git and each project's own toolchain
<!-- AC:END -->
