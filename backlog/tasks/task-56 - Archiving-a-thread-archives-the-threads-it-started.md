---
id: TASK-56
title: Archiving a thread archives the threads it started
status: Done
assignee: []
created_date: '2026-12-05T20:24:02Z'
updated_date: '2026-12-05T20:24:03Z'
labels:
  - fork
  - ux
milestone: m-0
dependencies: []
priority: medium
ordinal: 56000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Reported by the user: archiving a lead thread left its worker threads active as loose rows and the window jumped to one of them, instead of archiving them too and returning to the New thread screen.
<!-- SECTION:DESCRIPTION:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. electron/workspace/archive-family.ts and archiveSession in app-store-workspace.ts: the user's archive takes all descendants with it (children first) and shows the New thread screen for that project. A thread without children keeps upstream's behaviour of moving to the next thread, which an upstream test relies on. Verified in the app and by upstream's thread-menu and thread-hierarchy-archive specs. Not handled: a scheduled task that targets an archived thread keeps its schedule.
<!-- SECTION:FINAL_SUMMARY:END -->
