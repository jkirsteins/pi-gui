---
id: TASK-183
title: >-
  Reloading an open thread after adding your own pi-claude-bridge still loads
  the bundled copy
status: To Do
assignee: []
created_date: '2026-12-06T23:00:57Z'
updated_date: '2026-12-13T17:31:53Z'
labels: []
dependencies:
  - TASK-158
references:
  - https://github.com/jkirsteins/pi-gui/pull/34
priority: low
type: bug
ordinal: 181000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the fix for the review of PR #34 (bundle-claude-bridge, TASK-158). pi-gui decides whether to load its bundled pi-claude-bridge when a session is created. If the user adds their own copy afterwards and an already-open session reloads, that session keeps the bundled path chosen at creation. The extensions override drops the bundled copy, but the bridge's process-global `Symbol.for("claude-bridge:activeStreamSimple")` key can stop the user's copy from registering until the thread is reopened. Fixing this needs a hook before pi's reload.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test adds a user pi-claude-bridge to settings while a session is open, reloads the session, and the session has claude-bridge models from the user's copy only
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:31:53Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
