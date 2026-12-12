---
id: TASK-278
title: 'Lag probe: tag the remaining untagged main-process time after TASK-147'
status: Done
assignee: []
created_date: '2026-12-09T17:21:04Z'
updated_date: '2026-12-12T23:19:27Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/electron/diagnostics/lag-probe.ts
  - packages/pi-sdk-driver/src/runtime-supervisor.ts
  - TASK-246
parent_task_id: TASK-281
priority: medium
type: enhancement
ordinal: 287000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: after TASK-147 moved pi and its extensions out of Electron main, most stall time in main is still untagged: about 38 s/h of 55 s/h in the after session (~/Downloads/lag-results/after-task-147-v2). Before, it was 24 s/h of 32 s/h. Without tags we cannot say what remains in main or what to fix next. Likely candidates that the probe does not tag:
- receiving and decoding messages from the runtime utility processes (per-family message ports)
- the work after `await` in pi-gui's own handlers
- structured clone of state pushes
- garbage collection

Direction: add sections around the runtime-process message receive and dispatch path, and wrap the continuations of the busiest async handlers in sections. Consider sampling `process.memoryUsage` or `PerformanceObserver('gc')` to attribute GC pauses. Re-run the scripted workload and report the untagged share.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Messages received from runtime processes are timed under a named section such as runtime.receive:<type>
- [ ] #2 Garbage collection pauses in main are recorded and shown in the report
- [ ] #3 The design records what main time stays untagged in the scripted lag workload and why (harness teardown, thread-title generation after an await, native thread-start work), and why async hooks were rejected; follow-ups are TASK-281.34 and a note on TASK-281.3
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: lag-probe-tag-untagged-main-time (epic workflow subtask of TASK-281).

Criterion 3 changed by user decision (option A): the original target (untagged < half of main stall) cannot be met honestly. Spike: the remaining untagged time is native Chromium teardown, title generation in main after an await, and native thread-start work; async hooks make the stall 2-3x longer. Follow-ups: TASK-281.34, note on TASK-281.3.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #118: https://github.com/jkirsteins/pi-gui/pull/118
<!-- SECTION:FINAL_SUMMARY:END -->
