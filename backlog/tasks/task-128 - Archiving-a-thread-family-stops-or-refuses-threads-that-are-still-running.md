---
id: TASK-128
title: Archiving a thread family stops or refuses threads that are still running
status: To Do
assignee: []
created_date: '2026-12-06T18:50:48Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 128000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #19 (change offer-archive-on-done, TASK-70). The user-level archive (archiveSession in apps/desktop/electron/workspace/app-store-workspace.ts -> driver.archiveSession, packages/pi-sdk-driver/src/session-supervisor.ts:1035) only writes archivedAt and never stops a run. If the lead is running (a child messaged it while the archive card was open) or a worker such as the PR Babysitter is mid-run, "Archive task" and the sidebar's Archive leave archived threads running. Decide: stop running descendants on a family archive, or refuse/ask. Related: TASK-87.2 (archiving stops run, queue and schedules).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After archiving a thread and its descendants, none of them is running and none has queued messages
- [ ] #2 The behaviour is the same for the sidebar's Archive and the Done-stage Archive task card
<!-- AC:END -->
