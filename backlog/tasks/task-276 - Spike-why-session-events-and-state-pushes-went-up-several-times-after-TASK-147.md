---
id: TASK-276
title: >-
  Spike: why session events and state pushes went up several times after
  TASK-147
status: To Do
assignee: []
created_date: '2026-12-09T17:21:04Z'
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
ordinal: 285000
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
- [ ] #1 The task records sessionUpdated events, state pushes and UI state writes per streamed turn on the commit before 9f78a651 and on jk, from the scripted lag workload with the same size and input
- [ ] #2 If the counts differ by more than 20%, the cause is named with the code location and a fix task is filed; otherwise the task records that the rise came from workload
<!-- AC:END -->
