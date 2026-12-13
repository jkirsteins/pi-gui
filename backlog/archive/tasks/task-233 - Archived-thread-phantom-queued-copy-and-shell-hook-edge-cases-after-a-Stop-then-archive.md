---
id: TASK-233
title: >-
  Archived thread: phantom queued copy and shell-hook edge cases after a Stop
  then archive
status: To Do
assignee: []
created_date: '2026-12-07T17:32:18Z'
updated_date: '2026-12-13T17:34:06Z'
labels:
  - scheduled-tasks
  - thread-archive
dependencies: []
priority: low
type: bug
ordinal: 240000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #44 (TASK-203, change delete-schedules-of-archived-threads). Nothing is delivered in either case; these are leftover-state issues.

1. Stop and then archive during a queued start's save: the existing failed-start restore puts a phantom copy of the dropped message back into the archived thread's queue list. It is never delivered. The reviewer confirmed no prompt reaches pi, also after unarchive and a user send.
2. A shell command that is not the user's, from a queued shell start:
   - a Stop and then an archive during the extension `user_bash` hook record a cancelled result;
   - a result the hook returns is recorded without an archive check after the hook;
   - the refusal does not roll back `preview`.
   This is only reachable by a queued shell command starting, since agent paths reject `!`.

Details and probes are in that PR's `.pi/task/review-log.md`. A wider follow-up worth considering: a single delivery gate in packages/pi-sdk-driver/src/session-supervisor.ts that every non-user handoff passes through.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:34:06Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
