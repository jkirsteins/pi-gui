---
id: TASK-563.11
title: The host starts on its own, and the desktop app starts it and adds its windows
status: To Do
assignee: []
created_date: '2026-12-31T14:58:05Z'
labels:
  - server
  - architecture
dependencies:
  - TASK-563.10
documentation:
  - >-
    backlog/docs/doc-5 -
    Should-pi-gui-be-rewritten-in-Rust-Feasibility-report-TASK-442.1.md
  - backlog/docs/doc-4 - Rust-feasibility-study-evidence-TASK-442.1.md
  - docs/architecture.md
parent_task_id: TASK-563
priority: medium
ordinal: 811000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: apps/desktop/electron/main.ts builds the host and the desktop shell together. Next to windows, menus and IPC it wires the store, the runtime host handlers, orchestration, scheduled tasks, epic workflows, the MCP process, the phone bridge and extension views. A headless server needs the host without the shell (epic TASK-563). When the feasibility study (TASK-442.1) ran the store without Electron, it had to stub orchestration, scheduled tasks and epic workflows, because only main.ts builds them (backlog doc-4).

This is step 2 of the study's path (backlog doc-5, section 12), in parallel with TASK-563.12.

Read the confirmed decisions in epic TASK-563 before starting.

Needs TASK-563.10.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The whole host, with orchestration, scheduled tasks, epic workflows, the MCP process and the phone bridge, can be started by code other than the desktop app, without a window, a menu or an IPC handler
- [ ] #2 The desktop app starts that same host and adds its windows, menus, IPC, dialogs and notifications, and its flows behave as before on the real desktop app
- [ ] #3 Quit, crash recovery and restarting a pi runtime work in the desktop app as before
- [ ] #4 Focused tests start the host without the desktop shell, and docs/architecture.md describes the split
<!-- AC:END -->
