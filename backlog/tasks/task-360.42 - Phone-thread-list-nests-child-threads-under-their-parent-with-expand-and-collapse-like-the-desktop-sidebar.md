---
id: TASK-360.42
title: >-
  Phone thread list nests child threads under their parent with expand and
  collapse, like the desktop sidebar
status: To Do
assignee: []
created_date: '2026-12-17T21:22:39Z'
labels:
  - ios
  - remote
dependencies:
  - TASK-360.39
parent_task_id: TASK-360
priority: low
type: enhancement
ordinal: 582000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The desktop sidebar nests child threads under their parent, collapsed by default: an epic workflow's subtask leads under the workflow thread, and a plain thread's children under it (TASK-228.3 may move plain threads to pills too). The phone has no nesting list.

The user chose a simpler stand-in on 2026-12-17 in TASK-360.39: on the phone, an epic workflow's subtask leads are hidden from the list and appear as pills in the workflow thread's pill row. This task backlogs a real expand and collapse nesting list on the phone, if the pills turn out not to be enough. Not part of the running epic workflow.

Related tasks: TASK-360.39, TASK-228, TASK-228.3, TASK-360.28
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The phone's thread list can show a parent's child threads nested under it, collapsed by default, matching the desktop sidebar's nesting
- [ ] #2 A collapsed parent shows when a child is running or needs the user
- [ ] #3 Focused cargo tests and at most one focused UI test on a reused simulator cover both criteria
<!-- AC:END -->
