---
id: TASK-360.41
title: Desktop cleans up files uploaded from the phone
status: To Do
assignee: []
created_date: '2026-12-17T20:46:59Z'
labels:
  - desktop
  - remote
dependencies:
  - TASK-360.34
parent_task_id: TASK-360
priority: low
type: chore
ordinal: 581000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-360.34 (attach images and files from the phone) saves each file sent from the phone in pi-gui's app data folder, one subfolder per thread (`.../remote-uploads/<thread>/<file>`), at most 25 MB per file (workflow decision, 2026-12-17). The agent gets an absolute path to the file. Nothing removes these files, so the folder grows over time.

Decide when uploads may be deleted: for example when the thread is archived or deleted, or after an age limit, while a thread that still refers to a file keeps it. Not part of the running epic workflow.

Related tasks: TASK-360.34
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Files uploaded from the phone are deleted when their thread is archived or deleted, or by a documented age rule
- [ ] #2 A file that an open thread still refers to is never deleted
- [ ] #3 Focused desktop unit tests cover both criteria
<!-- AC:END -->
