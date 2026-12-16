---
id: TASK-360.11
title: Start a new thread from the phone
status: To Do
assignee: []
created_date: '2026-12-13T00:07:41Z'
updated_date: '2026-12-16T23:33:07Z'
labels:
  - remote
  - ios
  - desktop
dependencies:
  - TASK-360.10
  - TASK-360.31
  - TASK-360.32
  - TASK-360.33
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 431000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
To keep working away from the desk the user must be able to begin new work, not only answer existing threads.

Needs: the TestFlight build (so this is built while dogfooding) and the desktop remote API.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 From the phone the user picks a project, chooses local or worktree and Spec or Plan, types the first message, and the thread starts on the desktop exactly as with the desktop New thread flow
- [ ] #2 The phone opens the new thread once it has started
- [ ] #3 A refused start shows the desktop's error on the phone and creates nothing
- [ ] #4 Desktop validation tests and phone UI tests cover every criterion above
<!-- AC:END -->
