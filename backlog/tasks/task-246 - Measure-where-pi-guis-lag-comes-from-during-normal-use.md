---
id: TASK-246
title: Measure where pi-gui's lag comes from during normal use
status: To Do
assignee: []
created_date: '2026-12-08T14:37:07Z'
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
- [ ] #1 pi-gui can record event-loop delays in the main process and long tasks in the renderer during normal use, with what was running at the time (for example the IPC handler, snapshot build, git capture, transcript render or event relay)
- [ ] #2 The recording can be switched on without a rebuild, and costs little enough to run during a normal working session
- [ ] #3 A report from at least one real working session (several threads and a lifecycle task running) lists the largest sources of lag in main and in the renderer, with their durations and how often they happen
- [ ] #4 The report recommends which existing tasks (for example TASK-147, TASK-204, TASK-187) or new tasks remove the most measured lag, recorded in this task
<!-- AC:END -->
