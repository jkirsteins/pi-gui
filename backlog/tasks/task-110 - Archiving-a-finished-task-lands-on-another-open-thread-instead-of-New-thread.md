---
id: TASK-110
title: Archiving a finished task lands on another open thread instead of New thread
status: To Do
assignee: []
created_date: '2026-12-06T17:33:15Z'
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
