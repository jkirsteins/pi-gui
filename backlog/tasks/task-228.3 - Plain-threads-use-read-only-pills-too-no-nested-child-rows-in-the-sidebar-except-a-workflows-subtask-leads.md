---
id: TASK-228.3
title: >-
  Plain threads use read-only pills too: no nested child rows in the sidebar
  except a workflow's subtask leads
status: To Do
assignee: []
created_date: '2026-12-17T17:38:03Z'
labels:
  - desktop
  - ux
  - lifecycle
dependencies: []
parent_task_id: TASK-228
priority: medium
type: enhancement
ordinal: 580000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user wants no nested threads in the sidebar at all, with one exception: a workflow's subtask leads stay nested under the workflow thread. The first slice of TASK-228 (OpenSpec change worker-pills) does this only for lifecycle task threads. Plain threads (outside a lifecycle task) keep nested, writable children for now. Changing them too would modify about 35 existing scenarios (sidebar-thread-hierarchy, sidebar-child-activity, sidebar-model-mark, and tests that type into plain children), so it was split off.

What: apply one rule to every thread, with no plain-thread branch. Children of any thread (except a workflow's subtask leads) leave the sidebar and appear as read-only pills under their top thread. Rename the contract in apps/desktop/contracts/task-threads.ts to fit (the designer proposed leadOf, threadPillsOf, ThreadPill and PillRole, with isTaskWorkspace removed). Decide whether a thread with no children shows a lone Lead pill or no row; the designer recommended hiding the row, because 24 e2e tests measure positions around the message box. Coordinate with the iOS thread list (TASK-360.39), which mirrors the desktop sidebar.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Children of a plain thread have no sidebar row and appear as pills above the message box
- [ ] #2 A plain thread's child pill shows the read-only box with a button back to the top thread
- [ ] #3 A workflow's subtask leads stay nested under the workflow thread
- [ ] #4 Existing sidebar hierarchy, child activity and model mark specs are updated or removed to match
<!-- AC:END -->
