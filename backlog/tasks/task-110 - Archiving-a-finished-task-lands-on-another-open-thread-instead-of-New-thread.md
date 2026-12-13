---
id: TASK-110
title: Archiving a finished task lands on another open thread instead of New thread
status: To Do
assignee: []
created_date: '2026-12-06T17:33:15Z'
updated_date: '2026-12-13T17:17:59Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 110000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #16 (change skip-archived-thread-on-startup). When a thread that started child threads is archived, `selectionAfterArchivingFamily` (apps/desktop/electron/workspace/archive-family.ts) returns `{ selectedSessionId: "", activeView: "new-thread" }`. But `refreshStateNow` runs "" through `resolveSelectedSessionIdFromCatalog`, which treats "" as "no preference" and picks the project's first open thread. Result: the New thread view is active while another thread is selected (and possibly hydrated). PR #16 adds a startup-only way to select no thread on purpose; this path should use the same mechanism.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After archiving a thread with children in a project that has another open thread, app state has activeView new-thread and an empty selectedSessionId
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-127: Archive task on a lead without open workers should show New thread
Found in review of PR #19 (change offer-archive-on-done, TASK-70). archiveSession in apps/desktop/electron/workspace/app-store-workspace.ts uses selectionAfterArchiving (move to the next thread) when the archived thread has no open descendants, and selectionAfterArchivingFamily (New thread screen) only when it has some. A finished lead whose workers were already archived therefore lands on another thread after "Archive task" instead of New thread. The Done-stage archive should always show New thread for a lead; consider whether the lifecycle archive request should pass that intent. Related: TASK-110.

Acceptance criteria of TASK-127:
- [ ] #1 Accepting Archive task on a lead with no open workers shows the New thread screen
<!-- SECTION:NOTES:END -->
