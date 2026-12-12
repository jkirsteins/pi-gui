---
id: TASK-277
title: 'Main: move turn-changes computation off the main thread'
status: Done
assignee: []
created_date: '2026-12-09T17:21:04Z'
updated_date: '2026-12-12T21:06:08Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/electron/workbench/review-owner.ts
  - apps/desktop/electron/ipc/review-requests.ts
  - TASK-246
parent_task_id: TASK-281
priority: medium
type: enhancement
ordinal: 286000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lag probe (TASK-246) shows `ipc:pi-gui:get-turn-changes` (ReviewOwner.getTurnChanges, apps/desktop/electron/workbench/review-owner.ts:88) blocks Electron main for about 140 ms per call, with p95 175 ms and max 195 ms. That was 15 calls/h before TASK-147 and 26 calls/h after, about 4.8 s/h after. Each call is a full freeze of input, IPC and streaming relay for every thread. TASK-147 did not change it, because this is pi-gui's own git and diff work in main.

Direction: find the synchronous part (diff building, file reads, parsing git output) and move it to a worker or utility process, or make it incremental and cache per turn checkpoint. The renderer already gets the result asynchronously, so only the work in main must change.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 get-turn-changes on a turn that changed 50 files blocks the main event loop for less than 20 ms in total, checked by a core test with the lag probe on that reads the recording
- [ ] #2 The turn changes card shows the same files and diffs as before, checked by the existing turn-changes core tests
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: turn-changes-no-main-block. Lead finding: the lag probe times only the synchronous part of an IPC handler (before its first await). In getTurnChanges that part is validateTask in apps/desktop/electron/main.ts:1485, which calls store.snapshot() = structuredClone of the whole app state on every call.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #114: https://github.com/jkirsteins/pi-gui/pull/114
<!-- SECTION:FINAL_SUMMARY:END -->
