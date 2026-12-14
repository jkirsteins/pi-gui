---
id: TASK-281.8
title: Selecting a thread whose pi is starting holds the window action queue
status: Done
assignee: []
created_date: '2026-12-10T14:04:27Z'
updated_date: '2026-12-13T22:16:04Z'
labels:
  - desktop
  - runtime
  - performance
  - ux
dependencies: []
references:
  - apps/desktop/electron/application/app-store.ts
  - apps/desktop/electron/conversation/app-store-composer.ts
  - TASK-257
  - TASK-204.4
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 329000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-10 by the implementer of TASK-257 (slash command waits for pi outside the window queue).

What happens: with a project's pi still starting (runtime start gate held in tests), selecting a thread in that project updates the header at once, but main then loads the thread's history, and that load waits for the thread's pi. The wait runs inside the window's serialized action queue, so every later window action (for example opening Settings) waits until pi starts. No feedback, and the window stays stuck if pi never starts.

Proof from TASK-257's test: send /record-run in thread A, click thread B (same project, same pi), open Settings -> Settings waits until the gate is released. Without the click on B, Settings opens within 5 s.

TASK-204.4 (instant thread selection) only changes how fast the renderer shows the switch; it does not move this wait in main.

Direction: load the selected thread's history outside the window queue once its pi is ready, keeping the guard that stops a late load from undoing a newer selection. The user chose (2026-12-10) to split this from TASK-257 to keep that PR small.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With a project's pi held from starting, selecting a thread in that project and then opening Settings opens Settings within 5 s
- [ ] #2 The selected thread's history loads once its pi is ready, and a late load never overrides a newer selection
- [ ] #3 A core test with the runtime start gate held covers both
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: select-thread-loads-outside-window-queue
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #127: https://github.com/jkirsteins/pi-gui/pull/127
<!-- SECTION:FINAL_SUMMARY:END -->
