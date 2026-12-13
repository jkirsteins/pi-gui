---
id: TASK-281.2
title: 'Driver: coalesce sessionUpdated for thinking and tool-call argument deltas'
status: To Do
assignee: []
created_date: '2026-12-10T10:04:37Z'
updated_date: '2026-12-13T17:21:35Z'
labels:
  - desktop
  - performance
  - driver
dependencies: []
references:
  - packages/pi-sdk-driver/src/session-supervisor.ts
  - apps/desktop/electron/conversation/streaming-ui-publisher.ts
  - apps/desktop/tests/perf/lag-workload.spec.ts
  - TASK-276
parent_task_id: TASK-281
priority: high
type: enhancement
ordinal: 309000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-276 spike. In real use about 93% of sessionUpdated events do not come from text deltas. They come from non-text message_update events (thinking deltas and tool-call argument deltas). Each one emits a full-snapshot sessionUpdated with no coalescing, at packages/pi-sdk-driver/src/session-supervisor.ts:3308 (`return [sessionUpdatedEvent(record)]`) at 77532f58. This is not a TASK-147 regression, but it is the biggest lever for main and renderer work during real streaming: the real after-TASK-147 recording had about 137k sessionUpdated per hour.

The scripted lag workload streams no thinking and no tool-call deltas, so it cannot show this path today.

Fix: throttle these per session (for example one per 50 ms with the latest snapshot, flushed before any other event of that session), or skip the event when the snapshot did not change. Extend the scripted workload with thinking and tool-call argument deltas so the result is measurable.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The scripted lag workload streams thinking deltas and tool-call argument deltas
- [ ] #2 sessionUpdated events per thinking or tool-call argument delta in the workload are 0.2 or less
- [ ] #3 The last snapshot of a session is never lost: the final sessionUpdated before runCompleted carries the latest state
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-281.4: Main: coalesce state pushes caused by runtime process status changes
Why: found by the TASK-276 spike. Each runtime utility process state change (starting -> ready and so on) calls RuntimeFamilies.setState (runtime-families.ts:597-601 at 77532f58) -> onStatusChanged: () => this.emit() (app-store.ts:470). Each one publishes a full app state push, about 2 per process start. In the scripted lag workload (size full) this adds about 41 pushes per run: state.push went from about 395 to about 438 per run (+11% per turn). Every push also costs the renderer a full re-handle (see TASK-275).

Fix: coalesce these emits, for example through the existing streaming publisher or a microtask or frame debounce.

Acceptance criteria of TASK-281.4:
- [ ] #1 state.push calls per full scripted lag workload run are within 3% of the pre-TASK-147 level (about 395)
- [ ] #2 A runtime status change still reaches the renderer within one frame
<!-- SECTION:NOTES:END -->
