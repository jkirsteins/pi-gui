---
id: TASK-281.2
title: 'Driver: coalesce sessionUpdated for thinking and tool-call argument deltas'
status: Done
assignee: []
created_date: '2026-12-10T10:04:37Z'
updated_date: '2026-12-13T23:53:34Z'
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
The runtime-status push coalescing (old TASK-281.4) that the 2026-12-13 backlog trim copied into these notes moved to its own subtask TASK-281.36 on 2026-12-13, at the user's choice. This task covers only its own three acceptance criteria (driver sessionUpdated coalescing for thinking and tool-call argument deltas).

Picked up as Spec task, OpenSpec change: coalesce-delta-session-updates
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #126: https://github.com/jkirsteins/pi-gui/pull/126
<!-- SECTION:FINAL_SUMMARY:END -->
