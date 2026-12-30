---
id: TASK-281.37
title: >-
  Lag workload: full-size recording has no main-process summary and no end
  record
status: To Do
assignee: []
created_date: '2026-12-13T21:48:23Z'
updated_date: '2026-12-29T21:45:36Z'
labels:
  - desktop
  - performance
  - tooling
dependencies: []
references:
  - apps/desktop/tests/perf/lag-workload.spec.ts
  - apps/desktop/scripts/lag-probe/workload-cli.ts
  - TASK-364
  - TASK-281.36
  - TASK-281.2
parent_task_id: TASK-281
priority: medium
type: bug
ordinal: 444000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the epic's re-measurements (TASK-281) need full-size scripted lag workload recordings, but a full-size recording currently lacks the main process's final summary records and its `end` record. So it fails the workload's own `session-event:assistantDelta` check, and its numbers are not usable.

Found by the TASK-281.2 designer on 2026-12-13, on the jk base, before any TASK-281.2 change, in a throwaway clone. Command: `pnpm --dir apps/desktop run perf:lag-workload` with size full (PI_GUI_LAG_WORKLOAD_SIZE=full). To reach this failure, the sidebar startup race ("rows 5, expected 8", formerly TASK-281.3, now tracked in TASK-364) first had to be patched in the clone. The smoke size records the summary and end record fine (TASK-281.2 uses smoke for its checks).

Related tasks: TASK-364 (sidebar race blocks full size first), TASK-281.36 (its state.push criterion is measured on a full-size run), TASK-281.2 (where this was found).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A full-size scripted lag workload run on jk, with the sidebar race fixed or worked around, writes main-process summary records and an end record
- [ ] #2 The full-size run passes the workload's existing session-event:assistantDelta check
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-29: the user closed epic TASK-281 now, on the Dec 15 numbers: on a copy of their data, jk had 0 slow composer keydowns out of 150 and 2 slow hovers out of 72 (before commit 64d05be5 the median slow keydown was 2.6 s). This work is no longer wanted. Also, it was only needed for full-size scripted measurements, which the epic no longer runs.
<!-- SECTION:NOTES:END -->
