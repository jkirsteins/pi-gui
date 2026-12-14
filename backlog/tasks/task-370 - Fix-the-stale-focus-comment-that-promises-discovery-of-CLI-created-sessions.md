---
id: TASK-370
title: Fix the stale focus comment that promises discovery of CLI-created sessions
status: To Do
assignee: []
created_date: '2026-12-14T11:07:16Z'
labels:
  - startup
dependencies: []
priority: low
type: chore
ordinal: 450000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #131 (OpenSpec change lean-startup-loading).

The comment at apps/desktop/electron/application/app-store.ts:5741 (at review commit 266cbffa) still says that focusing the window discovers new CLI sessions. After lean-startup-loading, the focus code only picks up settings changes and updates to the selected transcript. Threads made outside pi-gui are no longer discovered.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The window focus comment in app-store.ts describes only what focus does now (settings check, selected transcript reload)
<!-- AC:END -->
