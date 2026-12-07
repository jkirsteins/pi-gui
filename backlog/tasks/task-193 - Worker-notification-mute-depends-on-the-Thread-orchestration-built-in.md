---
id: TASK-193
title: Worker notification mute depends on the Thread orchestration built-in
status: To Do
assignee: []
created_date: '2026-12-06T23:50:55Z'
labels:
  - notifications
  - desktop
dependencies: []
priority: low
type: chore
ordinal: 190000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE on PR #38 (TASK-82, change quiet-notifications). The host listens for the plugin's pi-gui:notifications-muted event inside the orchestration runtime extension (apps/desktop/electron/orchestration/orchestration-runtime.ts). If that built-in is disabled, worker threads are not muted. Consider moving the listener to an always-loaded host extension, or document the dependency.
<!-- SECTION:DESCRIPTION:END -->
