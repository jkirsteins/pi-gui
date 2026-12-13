---
id: TASK-163
title: >-
  Unknown thread from a non-parent addressing a worker by child thread id clears
  a live worker
status: To Do
assignee: []
created_date: '2026-12-06T21:59:32Z'
updated_date: '2026-12-13T17:30:38Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/src/workers.ts
  - apps/desktop/electron/orchestration/app-store-orchestration.ts
priority: low
type: bug
ordinal: 161000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #36 (change one-worker-per-role, TASK-90). A worker's child thread id resolves only from its parent thread. If another thread of the task (for example the babysitter) calls send_message_to_thread with that child thread id, pi-gui returns "Unknown thread", and the lifecycle plugin releases the recorded worker even though it is still live. A second worker for that role can then be created. Fix: release on Unknown thread only for the session id, or only when the caller is the thread that created the worker.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:30:38Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
