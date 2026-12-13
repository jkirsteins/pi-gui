---
id: TASK-175
title: >-
  Model picker misses claude-bridge models for a workspace added while a thread
  is open
status: To Do
assignee: []
created_date: '2026-12-06T22:42:41Z'
updated_date: '2026-12-13T17:26:04Z'
labels: []
dependencies:
  - TASK-158
references:
  - https://github.com/jkirsteins/pi-gui/pull/34
priority: medium
type: bug
ordinal: 173000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the implementer of bundle-claude-bridge (TASK-158, PR #34). pi-claude-bridge registers its provider only for the first loader in a process while a session holds its global key. pi-gui's runtime (model picker, Settings inventory) normally loads before any session, so it gets the models. But a workspace added later, while a thread is already open, can show no claude-bridge models in the picker until a reload. Not reproduced in the app yet; the driver tests load the runtime first to avoid it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test opens a thread, then adds a second workspace, and the second workspace's model list includes claude-bridge models
- [ ] #2 The fix does not register the claude-bridge provider twice in any session
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:26:04Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite. Reloading fixes it.

---
<!-- COMMENTS:END -->
