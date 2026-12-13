---
id: TASK-306
title: Order pull request pushes from the app to the lifecycle plugin
status: To Do
assignee: []
created_date: '2026-12-10T13:14:02Z'
updated_date: '2026-12-13T17:35:42Z'
labels:
  - lifecycle
  - desktop
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/73
  - apps/desktop/electron/orchestration/orchestration-runtime.ts
priority: low
type: enhancement
ordinal: 325000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The app's orchestration extension pushes `pi-gui:pull-requests` (the thread's PullRequestRecords) to the lifecycle plugin at session start and at the end of each run, so the merge and archive cards can link the task's pull request (PR #73, change `recap-merge-archive-cards`).

The push has no ordering protection. If the startup request and a run-end request overlap and the startup reply arrives last, an older (for example empty) list overwrites the newer one, and a card can lose its PR link.

Review of PR #73 reproduced this with a fake bridge that held the startup reply. Today's real main handler answers from a synchronous in-memory cache after shared initialization, so reordering was not shown on the real Electron path. It becomes a real bug if the host handler gains asynchronous work.

Possible fix: tag each request with a sequence number in the extension and drop a reply older than the last one emitted.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A startup reply that resolves after a newer run-end reply does not overwrite the newer pull request list in the plugin
- [ ] #2 A test holds the startup reply, releases it after the run-end push, and asserts only the newer list is kept
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:35:42Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
