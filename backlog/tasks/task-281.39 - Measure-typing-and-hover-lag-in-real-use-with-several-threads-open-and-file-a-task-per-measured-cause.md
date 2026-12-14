---
id: TASK-281.39
title: >-
  Measure typing and hover lag in real use with several threads open, and file a
  task per measured cause
status: In Progress
assignee: []
created_date: '2026-12-13T23:16:12Z'
updated_date: '2026-12-14T08:16:02Z'
labels:
  - desktop
  - performance
  - renderer
dependencies: []
references:
  - TASK-246
  - TASK-275
  - apps/desktop/electron/diagnostics/lag-probe.ts
  - apps/desktop/electron/diagnostics/lag-probe-renderer-core.ts
  - apps/desktop/electron/diagnostics/lag-probe-preload.ts
parent_task_id: TASK-281
priority: high
type: spike
ordinal: 446000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user reported on 2026-12-14 that typing in the composer and mouseover (hover) effects are very laggy when several threads are open. This is the main problem the user wants fixed in epic TASK-281. The user decided: measure first, then focus the epic only on causes the measurement shows. Nothing guessed or assumed.

Blind spot: no lag measurement was made after TASK-275 merged (2026-12-10, PR #78: delta state pushes, memoized sidebar and timeline). The last real-use recordings are from 2026-12-09 (~/Downloads/lag-results/before-task-147-v2 and after-task-147-v2). TASK-275 proved its gain only on the scripted smoke workload with two threads, not on the user's real setup. So nobody knows what causes the lag today.

What the workflow lead saw on 2026-12-14 (read-only, on the user's running pi-gui, not a measurement):
- The renderer process used about 3.5 GB of memory and about 51% CPU. A 5 s native `sample` showed its main thread running JavaScript about 44% of the time, in a moment that looked calm.
- The main process used about 1.8 GB and about 14% CPU.
- Machine load was 49 on 10 cores (other worktrees were running eslint and tests). Record machine load with every measurement, because the epic's final check needs a calm machine.
- The lag probe records slow keydown, mousedown, mouseup, pointerdown and pointerup (lag-probe-renderer-core.ts), and stalls, but no hover (pointer move or pointer over). So hover lag cannot be measured today.

Scope:
1. Make hover lag measurable: the lag probe records slow pointer moves or hovers (for example the delay from a pointer event to its next frame), with a test.
2. Record real use on current jk with the lag probe (PI_GUI_LAG_PROBE=1, then `pnpm --dir apps/desktop run lag-report`), with several threads open (some streaming), while the user types and hovers. Only the user can make this recording: ask the user to run it, give the exact launch command for their packaged app, and say how long to run it.
3. From the recording, name the causes of slow keydowns and slow hovers: renderer stalls and their tagged sections (render, state push, GC), main-process stalls and their tags, memory, and machine load.
4. For each cause that takes more than 10% of the slow-interaction time, file a subtask of TASK-281 with the numbers, or name the existing subtask that covers it.
5. For each open TASK-281 subtask, write whether the recording shows it matters for typing or hover lag. Open subtasks on 2026-12-14: TASK-281.2, 281.5, 281.17 (running), and 281.24, 281.27, 281.36, 281.37 (taken out of the workflow until this measurement says they matter).

Out of scope: fixing the causes. Each cause gets its own subtask.

Related tasks: TASK-246 (first lag measurement), TASK-275 (renderer push fix), TASK-281.2, TASK-281.5, TASK-281.6, TASK-281.37 (full-size scripted workload is broken; not needed for a real-use recording).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The lag probe records slow hover (pointer move or pointer over) interactions, checked by an automated test
- [ ] #2 A lag probe recording of real use on jk, with several threads open while the user types and hovers, is reported in this task's notes: slow keydown and slow hover counts and medians, renderer and main stalls with their tagged causes, and machine load
- [ ] #3 Every cause that takes more than 10% of the slow-interaction time has a TASK-281 subtask with its numbers, or is mapped to an existing subtask
- [ ] #4 The notes state for each open TASK-281 subtask whether the recording shows it matters for typing or hover lag
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-14: started as a Spec task, OpenSpec change `lag-probe-hover-interactions`. User decision: record real use from a packaged build of this task's branch (current jk plus the hover probe) before merge; 20 to 30 minutes, several threads open, some streaming, typing and hovering; machine load recorded with the session. Analysis and subtask filing happen before the merge.
<!-- SECTION:NOTES:END -->
