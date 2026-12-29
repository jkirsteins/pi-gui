---
id: TASK-281.36
title: 'Main: coalesce state pushes caused by runtime process status changes'
status: To Do
assignee: []
created_date: '2026-12-13T19:31:06Z'
updated_date: '2026-12-29T21:44:19Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/electron/application/app-store.ts
  - TASK-276
  - TASK-281.2
  - TASK-281.4
  - TASK-275
parent_task_id: TASK-281
priority: low
type: enhancement
ordinal: 442000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-276 spike. Each runtime utility process state change (starting -> ready and so on) calls RuntimeFamilies.setState (runtime-families.ts:597-601 at 77532f58) -> onStatusChanged: () => this.emit() (app-store.ts:470). Each one publishes a full app state push, about 2 per process start. In the scripted lag workload (size full) this adds about 41 pushes per run: state.push went from about 395 to about 438 per run (+11% per turn). Every push also costs the renderer a full re-handle (see TASK-275).

Fix idea from the spike: coalesce these emits, for example through the existing streaming publisher or a microtask or frame debounce.

History: this was TASK-281.4. It was archived and folded into TASK-281.2's notes in the 2026-12-13 backlog trim. When TASK-281.2 was picked up, the user chose to keep TASK-281.2 to the driver delta coalescing only and to file this work again as its own subtask.

Related tasks: TASK-281.2 (driver sessionUpdated coalescing), TASK-276 (spike), TASK-275 (renderer re-handle cost).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 state.push calls per full scripted lag workload run are within 3% of the pre-TASK-147 level (about 395)
- [ ] #2 A runtime status change still reaches the renderer within one frame
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-29: the user closed epic TASK-281 now, on the Dec 15 numbers: on a copy of their data, jk had 0 slow composer keydowns out of 150 and 2 slow hovers out of 72 (before commit 64d05be5 the median slow keydown was 2.6 s). This work is no longer wanted. Also, TASK-281.39's real-use measurement showed state pushes are cheap now, so this does not matter for typing or hover lag.
<!-- SECTION:NOTES:END -->
