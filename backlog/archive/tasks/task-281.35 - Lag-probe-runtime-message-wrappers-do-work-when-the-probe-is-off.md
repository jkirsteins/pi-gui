---
id: TASK-281.35
title: 'Lag probe: runtime message wrappers do work when the probe is off'
status: To Do
assignee: []
created_date: '2026-12-12T23:00:14Z'
updated_date: '2026-12-13T17:39:29Z'
labels:
  - desktop
  - performance
  - lag-probe
dependencies: []
references:
  - apps/desktop/electron/runtime/spawn-runtime.ts
  - apps/desktop/electron/runtime/runtime-families.ts
  - TASK-278
parent_task_id: TASK-281
priority: low
type: enhancement
ordinal: 418000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #118 (TASK-278). With the lag probe off (PI_GUI_LAG_PROBE unset), the runtime message listener in apps/desktop/electron/runtime/spawn-runtime.ts (around line 50) and the event delivery wrapper in apps/desktop/electron/runtime/runtime-families.ts (around line 548) still wrap every message, build the dynamic tag string (`runtime.receive:<kind>` / `runtime.receive:event:<type>`) and create a callback before `section` checks whether the probe is active. No timing and no GC observer run, but it is not zero work on a hot path. Fix: check for an active probe first (or install the wrappers only when the probe is on), so the probe-off path is the plain listener.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the probe off, the runtime message listener and event delivery path build no section tag and create no extra closure per message
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:39:29Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
