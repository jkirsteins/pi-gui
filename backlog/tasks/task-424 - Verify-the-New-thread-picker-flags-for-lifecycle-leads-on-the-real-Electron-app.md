---
id: TASK-424
title: >-
  Verify the New thread picker flags for lifecycle leads on the real Electron
  app
status: To Do
assignee: []
created_date: '2026-12-16T13:27:26Z'
labels:
  - lifecycle
  - verification
dependencies: []
priority: low
type: task
ordinal: 528000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #170 (TASK-423.7, change lead-model-from-role-table).

TASK-423.7 makes lifecycle leads start on the role table's lead model and effort. The New thread composer marks only the pickers the user touched with the app-owned flags `pi-gui-model-picked` and `pi-gui-effort-picked` (helper `pickerFlags`, wired in apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx). The PR proves this with plugin tests and a desktop unit test only. There is no Electron run, because the core test lane has no claude-bridge provider. Root AGENTS.md and apps/desktop/AGENTS.md ask for verification on the real Electron surface before desktop work is done.

Wanted: an Electron check (or a test provider in the core lane) that starts a task thread from New thread with untouched pickers, with only the model picked, and with only the effort picked, and shows the lead's resulting model and effort.

Related tasks: TASK-423.7, TASK-423.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An automated Electron check shows a New thread lead's model and effort for untouched, model-picked and effort-picked composers
<!-- AC:END -->
