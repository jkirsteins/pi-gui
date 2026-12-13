---
id: TASK-281.4
title: 'Main: coalesce state pushes caused by runtime process status changes'
status: To Do
assignee: []
created_date: '2026-12-10T10:04:37Z'
updated_date: '2026-12-13T17:21:37Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/electron/runtime/runtime-families.ts
  - apps/desktop/electron/application/app-store.ts
  - TASK-276
parent_task_id: TASK-281
priority: low
type: enhancement
ordinal: 311000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-276 spike. Each runtime utility process state change (starting -> ready and so on) calls RuntimeFamilies.setState (runtime-families.ts:597-601 at 77532f58) -> onStatusChanged: () => this.emit() (app-store.ts:470). Each one publishes a full app state push, about 2 per process start. In the scripted lag workload (size full) this adds about 41 pushes per run: state.push went from about 395 to about 438 per run (+11% per turn). Every push also costs the renderer a full re-handle (see TASK-275).

Fix: coalesce these emits, for example through the existing streaming publisher or a microtask or frame debounce.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 state.push calls per full scripted lag workload run are within 3% of the pre-TASK-147 level (about 395)
- [ ] #2 A runtime status change still reaches the renderer within one frame
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:21:37Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-281.2, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
