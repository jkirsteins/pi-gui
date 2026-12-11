---
id: TASK-276
title: >-
  Spike: why session events and state pushes went up several times after
  TASK-147
status: Done
assignee: []
created_date: '2026-12-09T17:21:04Z'
updated_date: '2026-12-10T10:04:52Z'
labels:
  - desktop
  - performance
  - driver
dependencies: []
references:
  - packages/pi-sdk-driver/src/runtime-supervisor.ts
  - apps/desktop/electron/application/app-store.ts
  - TASK-147
  - TASK-246
parent_task_id: TASK-281
priority: high
type: spike
ordinal: 100
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: comparing two real sessions recorded with the lag probe (TASK-246) shows activity in main rose sharply after TASK-147 (pi runtime moved to per-family utility processes). The recordings are in ~/Downloads/lag-results/: before = first 3.7 h of before-task-147-v2, after = after-task-147-v2 (7.9 h).

| Per hour | Before | After |
| --- | --- | --- |
| `session-event:sessionUpdated` | 23,241 | 137,020 |
| `state.push` calls | 2,940 | 5,114 |
| `ui-state.write` calls | 267 | 1,156 |
| main stalls | 148 | 362 |

As a result, main stall time per hour went up (32 s/h -> 55 s/h) although long freezes became rarer (8.1 -> 3.5 blocks of 500 ms or more per hour; max 12.2 s -> 1.4 s). The renderer pays per push too (see the renderer state-push task).

The two sessions differ in workload, and the probe does not record thread or turn counts, so part of this may be more parallel work. But a 6x rise in sessionUpdated events looks like the runtime process boundary emits or relays more events than before: duplicates, per-process echoes, or updates no longer coalesced.

Find out: count sessionUpdated events per streamed token or turn on jk before and after the TASK-147 merge (9f78a651), with the scripted lag workload and the same input. Identify the source of any extra events and file the fix.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The task records sessionUpdated events, state pushes and UI state writes per streamed turn on the commit before 9f78a651 and on jk, from the scripted lag workload with the same size and input
- [x] #2 If the counts differ by more than 20%, the cause is named with the code location and a fix task is filed; otherwise the task records that the rise came from workload
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Spike result (2026-12-10). Scripted lag workload, size full, 3 runs per commit, 19 model requests and 2,400 streamed chunks per run. Before = 0e63c1c8 (9f78a651^1), after = 77532f58 (jk).

| Per turn (median) | Before | After | Diff |
| --- | --- | --- | --- |
| sessionUpdated events | 136.8 | 136.8 | 0% |
| state.push | 20.8 | 23.1 | +11% |
| ui-state.write | 1.89 | 2.74 | +47% |

Raw per run: sessionUpdated calls 5200/5200/5200 vs 5198/5202/5200 (each event is timed twice, so events = calls / 2); state.push 394/398/395 vs 436/439/439; ui-state.write 36/36/36 vs 54/52/52.

Findings:
- TASK-147 does not duplicate, echo or un-coalesce session events. The 6x rise in the real recordings is mostly workload: the after session did about 4x more work per hour (assistantDelta 4.1x, runCompleted 3.5x, tool events 4.6x).
- ui-state.write +47%: each thread is its own runtime family, so a first open starts a utility process (about 500 ms; runtime-families.ts ensureProcess :397 -> startProcess :517 at 77532f58). The open-long-threads phase went 0.97 s -> 6.48 s, and the two 250 ms debounced writes per open no longer merge. Fix: TASK-281.1.
- state.push +11% (below 20%): RuntimeFamilies.setState (runtime-families.ts:597-601) -> onStatusChanged emit (app-store.ts:470), about 2 pushes per process start. Fix: TASK-281.4.
- In real use about 93% of sessionUpdated come from thinking and tool-call argument deltas, each a full snapshot with no coalescing (session-supervisor.ts:3308). Not a regression, but the biggest lever. Fix: TASK-281.2.
- The full-size workload fails on jk when the thread list arrives late. Fix: TASK-281.3.

Raw recordings and instrumentation patches: /tmp/t276-out/ (temporary).
<!-- SECTION:FINAL_SUMMARY:END -->
