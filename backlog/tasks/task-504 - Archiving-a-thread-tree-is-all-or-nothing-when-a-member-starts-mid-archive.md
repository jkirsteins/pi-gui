---
id: TASK-504
title: Archiving a thread tree is all-or-nothing when a member starts mid-archive
status: To Do
assignee: []
created_date: '2026-12-27T03:22:02Z'
labels: []
dependencies: []
type: bug
ordinal: 710000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #272 (TASK-437.4, change auto-archive-finished-sub-threads). Archiving a tree checks that every member is idle, marks only the root as archiving, then writes each member's archive one at a time. If the user starts member B while member A's archive write is in flight, B's guarded write refuses it. The tool then reports the target as skipped, but A is already archived and its owned worktree and scheduled tasks may be removed. The same sequence already exists on jk, in archiveIdleChild (apps/desktop/electron/orchestration/app-store-orchestration.ts) for workflow leads, and in the sidebar Archive. A fix likely needs a lock across sessions in the driver, or marking every member as archiving before the first write.
Related tasks: TASK-437.4
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Starting a member during a tree archive either archives nothing or is refused for the whole tree
- [ ] #2 The tool result matches what was actually archived
<!-- AC:END -->
