---
id: TASK-473.32
title: >-
  Phone UI tests for the glass UI on the fake host: Backlog task detail, layout
  probe, iPad split view
status: To Do
assignee: []
created_date: '2026-12-27T00:54:46Z'
updated_date: '2026-12-29T16:48:19Z'
labels:
  - ios
  - testing
dependencies:
  - TASK-473.31
parent_task_id: TASK-473
priority: medium
type: chore
ordinal: 708000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the UI tests that the "Phone glass UI and Settings" change (PR #260) lost when the demo was removed, and that need its tab bar, Backlog tab and headers. Builds on the fake-host launch switch from TASK-473.31.
Scope: UI tests against the fake desktop host for: a row's task ID opening the Backlog tab's task detail; the layout size and overlap probe on the thread screen and the Backlog tab; iPad split view with threads.
Waits on TASK-473.31 and on PR #260 being merged into jk (not a TASK-473 subtask, so the workflow thread adds this task to the plan only after #260 merges).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 UI tests for task detail from a row's task ID, the layout probe on the thread screen and Backlog tab, and iPad split view pass against the fake host with no desktop
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-27: PR #260 merged into jk (merge commit 34bc03e02), so this task can run. Tab identifiers: tab-threads, tab-backlog, tab-settings, new-thread. On iOS 26 a tab shown more than once loses its identifier, so find New thread as the tab bar button "New thread".

2026-12-29: TASK-473.31 builds the fake desktop as a program on the Mac, without backlog data. This task adds the backlog content its tests need to that program.
<!-- SECTION:NOTES:END -->
