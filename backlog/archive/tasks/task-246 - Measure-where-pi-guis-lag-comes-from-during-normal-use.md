---
id: TASK-246
title: Measure where pi-gui's lag comes from during normal use
status: Done
assignee: []
created_date: '2026-12-08T14:37:07Z'
updated_date: '2026-12-09T17:23:14Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/electron/main.ts
  - apps/desktop/electron/application/app-store.ts
  - apps/desktop/src/app/App.tsx
priority: high
type: spike
ordinal: 255000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's base requirement is that the UI is always responsive. The responsiveness work so far rests on reasoning and one measured extension, not on a profile of how the app is actually used:
- TASK-147 (PR #49) moves pi and its extensions out of Electron's main process. That removes freezes caused by extension code, proven by its tests. Measured example: pi-hermes-memory blocks main 0.3-2 s at startup and 120-430 ms per new thread.
- But main still relays every thread's events, builds the full app snapshot, captures git changes per turn and writes the catalog.
- The renderer waits on a full snapshot round-trip for most actions and renders long transcripts. TASK-204 targets that.

One sample on 2026-12-08, with the packaged app up 15 h: main about 2% CPU and 0.8 GB; renderer about 25-27% CPU and 1.5 GB. That hints the renderer may be the bigger source of lag today, but one sample proves nothing.

Goal: find out, with data from normal use (many threads, lifecycle tasks running, long transcripts), which work actually causes the lag the user feels, so the responsiveness tasks (TASK-147, TASK-204, TASK-187 and others) can be ordered by real effect. Measure both before and after TASK-147 if possible.

The probe must be cheap enough to leave on in normal use, or easy to switch on.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 pi-gui can record event-loop delays in the main process and long tasks in the renderer during normal use, with what was running at the time (for example the IPC handler, snapshot build, git capture, transcript render or event relay)
- [x] #2 The recording can be switched on without a rebuild, and costs little enough to run during a normal working session
- [x] #3 A report from at least one real working session (several threads and a lifecycle task running) lists the largest sources of lag in main and in the renderer, with their durations and how often they happen
- [x] #4 The report recommends which existing tasks (for example TASK-147, TASK-204, TASK-187) or new tasks remove the most measured lag, recorded in this task
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-08: built as OpenSpec change `lag-probe`, merged in PR #56 (7cadca09). The probe is switched on with PI_GUI_LAG_PROBE=1. The report command is `pnpm --dir apps/desktop run lag-report`, and the scripted workload is `perf:lag-workload`.

2026-12-09 findings from two real sessions (~/Downloads/lag-results/before-task-147-v2 and after-task-147-v2; before = first 3.7 h, compared per hour and per action; the machine was busy in both, load about 35 on 10 cores). TASK-147 removed the long freezes in main: max 12.2 s -> 1.4 s, stalls of 500 ms or more 8.1/h -> 3.5/h, p95 537 -> 342 ms, untagged main time per session event about 1.0 -> 0.3 ms. It did not improve typing: the median slow keydown went 552 -> 576 ms. 126 of 143 slow keydowns fell inside renderer stalls, which are dominated by handling and re-rendering the full app state on every push (11.8 -> 13.8 ms per push, render:app 6.8 -> 17.9 ms). Activity per hour rose sharply after TASK-147: sessionUpdated 23k -> 137k, state pushes 2.9k -> 5.1k, ui-state writes 270 -> 1,160.

Recommendations, in order: TASK-276 (spike: did TASK-147 add events?), then TASK-275 (renderer: stop full-state re-handling and re-rendering; the main fix for typing lag), TASK-279 (ui-state.write about 45 ms sync per call, 52 s/h), TASK-277 (get-turn-changes about 140 ms per call), TASK-230 (backlog repository listing about 135 ms per call), TASK-278 (tag the remaining untagged main time). TASK-204 stays relevant for actions that wait on main, but does not fix per-push cost.
<!-- SECTION:NOTES:END -->
