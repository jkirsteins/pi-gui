---
id: TASK-281.39
title: >-
  Measure typing and hover lag in real use with several threads open, and file a
  task per measured cause
status: Done
assignee: []
created_date: '2026-12-13T23:16:12Z'
updated_date: '2026-12-15T17:43:09Z'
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
- [x] #2 A lag probe recording of real use on jk, with several threads open while the user types and hovers, is reported in this task's notes: slow keydown and slow hover counts and medians, renderer and main stalls with their tagged causes, and machine load
- [x] #3 Every cause that takes more than 10% of the slow-interaction time has a TASK-281 subtask with its numbers, or is mapped to an existing subtask
- [x] #4 The notes state for each open TASK-281 subtask whether the recording shows it matters for typing or hover lag
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-14: started as a Spec task, OpenSpec change `lag-probe-hover-interactions`. User decision: record real use from a packaged build of this task's branch (current jk plus the hover probe) before merge; 20 to 30 minutes, several threads open, some streaming, typing and hovering; machine load recorded with the session. Analysis and subtask filing happen before the merge.

## Real-use recording (2026-12-15, AC #2)

Branch build of jk plus the hover probe (PR #135), pid 38112, one window. 83 min (5051 s in the frozen copy). Active use in minutes 0 to 11 and 82 to 84; in between threads streamed with the user away. Durable copy: ~/Downloads/lag-results/task-281-39-real-use/ (rec.jsonl = frozen at 18:10, full-recording.jsonl = whole file incl. the sampled minute, report.md, renderer.sample.txt, main.sample.txt, scripts/ with the attribution scripts).

Slow interactions (100 ms or more):
| | Count | Median | Calm (n, median) | Busy (n, median) |
| --- | --- | --- | --- | --- |
| keydown (composer) | 142 | 1524 ms | 21, 2112 ms | 121, 1392 ms |
| pointerover (hover) | 74 | 460 ms | 13, 408 ms | 61, 480 ms |
Handling takes 5 ms or less; nearly all of it is input delay.

Where slow-interaction time goes (time inside each interaction, by what was blocked):
| | Renderer block >= 1 s | Main block only | Renderer block < 1 s | No block |
| --- | --- | --- | --- | --- |
| keydown calm / busy | 91% / 92% | 5% / 3% | 2% / 3% | 2% / 2% |
| pointerover calm / busy | 41% / 66% | 37% / 25% | 4% / 1% | 18% / 8% |
Over all slow key and hover time (278 s): renderer blocks >= 1 s 85%, main-only 9% (26% of hover time).

Renderer stalls: 1596 blocks, 238 s. 47 blocks of 2.2 to 2.8 s and one of 7.6 s, 118 s, about 99% untagged. render:app 114 s total but p50 65 ms (5 to 6% of slow keydown time); render:sidebar, render:timeline, render:composer, ipc state-changed each under 1%. No block over about 110 ms while the user was away and threads streamed. Big blocks are the same size calm (median 2328 ms, 11) and busy (2487 ms, 37).

Main stalls: 547 blocks, 187 s, 74 over 500 ms, max 1.9 s (event loop). Active use: 437 blocks, 177 s, 72 over 500 ms, 141 s untagged. Idle: 110 blocks, 10 s, 2 over 500 ms. Tagged: gc:minor 15 s, orchestration.project 9 s, state.push 3 s, backlog IPC (list-backlog-repositories, watch-backlog, get-backlog-tasks, get-backlog-task about 0.4 s per call) 5.4 s, ui-state.write 2 s.

Native sample (60 s while the user typed, after the frozen copy): 271 slow keydowns, median 2192 ms. Renderer blocks of 3.5 to 4.9 s every about 6 s, in step with update-composer-draft (5 per 30 s), main blocks about 900 ms at the same rhythm. Renderer main thread: 59% in one microtask doing a deep recursive native copy (contextBridge copying a promise result), 7% ValueDeserializer, about 4% JavaScript, 17% idle. Main thread: busy about 31%; of that about 38% ValueSerializer and 26% ValueDeserializer (untagged by the probe), GC most of the rest.

Memory: renderer 1.8 GB before the sampled minute, 3.6 GB after; main 2.3 to 2.5 GB.

Machine load: 1006 samples, 261 busy (26%); load1 median 16, max 69 on 10 cores; other programs CPU median 36%, pi-gui CPU median 0.5%. During active use: 108 of 154 samples busy, load1 median 26, other programs CPU median 58%. The big stalls do not depend on load (same size calm and busy).

## Causes and subtasks (AC #3)
- Full DesktopAppState in IPC replies (update-composer-draft and 73 other preload calls resolve to it; it includes orchestrationChildren, about 30 MB per TASK-281.5), serialized by main, decoded and deep-copied by contextBridge in the renderer: 85% of slow key and hover time. Filed TASK-281.40.
- Untagged main-process stalls during active use (structured clone serialize and deserialize, GC): 26% of slow-hover time, 3 to 5% of keydown time. Filed TASK-281.41 (waits on TASK-281.40, then re-measures).
- Under 10%, no task: render:app (5 to 6% of keydown), main gc:minor (5% of hover), backlog IPC calls (6% of hover; TASK-230 covers backlog repository listing cost), orchestration.project (2%), "no block" hover time (9% overall; Event Timing cannot say more).

## Open TASK-281 subtasks (AC #4)
- TASK-281.2, 281.5, 281.17: Done before this recording, so already in the measured build. 281.5 removed the per-projection clone, but the children still travel in every full-state reply (see 281.40).
- TASK-281.24 (new thread freeze after Send): not shown to matter for typing or hover. 4 start-thread calls in the recording; start-thread also returns the full state, so it likely gains from 281.40.
- TASK-281.27 (instant drafts on thread switch): not shown to matter for typing or hover lag. It is about refused typing during a switch, which this recording cannot see.
- TASK-281.36 (coalesce state pushes on runtime status): does not matter. State pushes are cheap now: renderer ipc state-changed 1.9 s and main state.push 3 s over the whole recording, and no big renderer block while streaming without user input.
- TASK-281.37 (full-size scripted workload): does not matter for the cause; not needed for real-use recordings.
- TASK-281.38 (core test helper teardown): test tooling, unrelated to lag.
- TASK-281.40, 281.41: filed by this task, matter (see above).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #135: https://github.com/jkirsteins/pi-gui/pull/135
<!-- SECTION:FINAL_SUMMARY:END -->
