---
id: TASK-156
title: >-
  stop_child_thread: only a real stop makes a child archivable, even if the note
  fails
status: To Do
assignee: []
created_date: '2026-12-06T21:23:34Z'
updated_date: '2026-12-13T17:13:17Z'
labels:
  - orchestration
dependencies: []
priority: medium
type: bug
ordinal: 154000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes on PR #28 (TASK-87, change stop-babysitter-after-merge).

1. apps/desktop/electron/orchestration/app-store-orchestration.ts:767 adds the child to `stoppedByParent` even when `stopped` is false (the child was already idle). `unfinishedChildReason` (around line 860) then skips its "last run was stopped" and "last turn did not end with a reply" checks. So calling stop_child_thread on an idle child whose last run was incomplete, or was stopped by the user, makes it archivable. The tool's own guidance forbids that ("not a way to make a child eligible").
2. Lines 762-767: if `appendThreadNote` throws after the run was stopped, the tool reports an error and the child never enters `stoppedByParent`, so archive_child_threads refuses it ("last run was stopped").
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 stop_child_thread on an already idle child does not make an incomplete or user-stopped child archivable by archive_child_threads
- [ ] #2 When the stop note fails after the run was stopped, the child is still archivable in the same parent turn and the failure is reported as a warning
- [ ] #3 Each case has a test
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:13:17Z

---

Closed in the 2026-12-13 backlog trim: obsolete, because the code or process it refers to has changed since it was filed. archive-any-idle-child (PR #48) removed the stoppedByParent exemption.

---
<!-- COMMENTS:END -->
