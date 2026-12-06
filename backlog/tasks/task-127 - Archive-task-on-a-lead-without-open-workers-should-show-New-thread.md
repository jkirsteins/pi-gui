---
id: TASK-127
title: Archive task on a lead without open workers should show New thread
status: To Do
assignee: []
created_date: '2026-12-06T18:50:48Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 127000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #19 (change offer-archive-on-done, TASK-70). archiveSession in apps/desktop/electron/workspace/app-store-workspace.ts uses selectionAfterArchiving (move to the next thread) when the archived thread has no open descendants, and selectionAfterArchivingFamily (New thread screen) only when it has some. A finished lead whose workers were already archived therefore lands on another thread after "Archive task" instead of New thread. The Done-stage archive should always show New thread for a lead; consider whether the lifecycle archive request should pass that intent. Related: TASK-110.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Accepting Archive task on a lead with no open workers shows the New thread screen
<!-- AC:END -->
