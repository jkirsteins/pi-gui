---
id: TASK-281.24
title: >-
  New thread: the app freezes between Send and the thread appearing (spare
  runtime process, title generation out of main)
status: Done
assignee: []
created_date: '2026-12-12T15:20:45Z'
updated_date: '2026-12-22T13:32:41Z'
labels:
  - desktop
  - performance
  - ux
dependencies: []
references:
  - TASK-281.1
  - TASK-62
  - TASK-204.4
  - TASK-204.8
  - TASK-246
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 402000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Reported by the user 2026-12-12: after typing a new thread prompt and pressing Send (Start thread), the app freezes for a while before the thread opens and shows up in the sidebar.

What existing tasks cover:
- TASK-281.1: each new thread starts its own runtime utility process first (about 0.5 to 0.9 s since TASK-147). Fix idea: one pre-started spare process. Covers part of the wait.
- TASK-62 (merged/merging): Start thread shows "Starting thread..." and is disabled until the thread opens. Makes the wait visible, not shorter.
- TASK-204.8: New thread screen actions on the shared action helper (pending, no double runs, inline errors). Visible, not shorter.
- TASK-204.4 makes clicking an existing thread show it at once, but not creating one.

Not covered:
- Whether the whole window freezes (other clicks and scrolling stop) or only this flow waits. The lag probe (TASK-246) never measured new-thread creation on its own.
- The new thread does not appear in the sidebar and open at once.
- Worktree threads: `git worktree add` and setup may add seconds on top.

To do:
1. Measure with the lag probe (PI_GUI_LAG_PROBE=1) from Send to the thread showing, for a Local thread and a Worktree thread: total time, the steps (worktree create, runtime process start, session create, first state push), and main-process and renderer stalls during it.
2. Fix what makes the window freeze, so other window actions keep working during a start.
3. Show the new thread at once: in the sidebar and opened, with a visible "Starting..." state, and its history filling in when ready (as TASK-204.4 does for existing threads). A failed start removes it and shows the error.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A recorded measurement names the time per step from Send to the thread showing, for a Local and a Worktree thread
- [ ] #2 During a held new-thread start, switching threads and opening Settings happen at once, checked by a core test with the slow-main or start-gate hook
- [ ] #3 The new thread appears in the sidebar and opens immediately after Send, with a visible starting state, checked by a core test
- [ ] #4 A failed start keeps the starting thread, marked failed, with its steps and the error shown in it, until the user dismisses it
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-281.1: Thread open: first open of a thread waits about 0.5 s for a new runtime utility process
Why: found by the TASK-276 spike. Since TASK-147 each thread is its own runtime family (runtime-families.ts familyFor, about :217 at 77532f58), so the first request for a thread starts a new utility process (ensureProcess :397 -> startProcess :517). That costs about 500 ms before the request itself (about 3 ms) runs. Opening a thread for the first time, or creating a new thread, now waits about 0.5 to 0.9 s.

Measured with the scripted lag workload (size full, 3 runs each, 0e63c1c8 vs 77532f58): the `open-long-threads` phase (8 first opens) took 0.97 s before and 6.48 s after. In ensureSessionReady, getTranscript went from 2-6 ms to about 510 ms. Side effect: the two 250 ms debounced UI state writes per open (applyFastSessionSelection and hydrateSelectedSessionAfterSelection) no longer merge, so ui-state.write rose from 36 to 52-54 per run (+47% per turn).

Fix options: keep one pre-started spare utility process and hand it to the next family (a warm pool of 1, stays inside runtime-families.ts), or load the transcript for display without starting the family process. Raw data: /tmp/t276-out/ (may be gone after a reboot).

Acceptance criteria of TASK-281.1:
- [ ] #1 In the scripted lag workload (size full), the open-long-threads phase takes under 150 ms per opened thread on average
- [ ] #2 ui-state.write calls per full workload run are back to about 36 (within 10%)
- [ ] #3 Creating a new thread does not wait for a utility process to start when a spare one is ready

### TASK-281.34: Move thread-title generation out of Electron main (40 to 95 ms stall per new thread)
Found 2026-12-12 by the TASK-278 designer (lag probe tagging), from 13 full-size scripted workload runs on jk with a fake model provider.

pi-sdk-driver generates a new thread's title in Electron main, not in the runtime utility process. That costs 40 to 95 ms of on-CPU main time per thread start: model setup, synchronous file reads and module compiling. It runs after an `await`, so the lag probe's sections do not cover it and it shows as untagged. It is real lag the user feels, and it is now one of the largest remaining main stalls (main stalls only 165 to 400 ms per whole workload run).

Fix direction: run title generation in the thread's runtime process (where the model and extensions already live since TASK-147), or at least off main, keeping the current title behaviour and fallbacks. Related: TASK-281.24 (the app freezes between Send and a new thread appearing).

Acceptance criteria of TASK-281.34:
- [ ] #1 Starting a thread runs no title-generation work on Electron main, shown by a lag probe recording with no title-generation stall in main
- [ ] #2 Thread titles are still generated as before, including the fallback when the model call fails

OpenSpec change: instant-new-thread-start. Scope (user, 2026-12-21): new thread registers and opens at once on phone and desktop, setup steps shown inline in the thread, first message sent after setup, failed setup shows its error in the thread, plus a per-step timing measurement for Local and Worktree. Out of scope here: AC #2 (window stays responsive during a held start). Trigger: worktree thread start from the phone takes about 30 s before the sheet closes.

Implementation note (instant-new-thread-start, core test `a local and a worktree start record the time of each step`, machine under heavy load): Local start: total 933 ms (flags 0, session 904, publish 20). Worktree start: total 1094 ms (flags 0, worktree 152, load 22, session 810, publish 60). Scripted model and a small git repo; the real 30 s shows in the step rows and the [thread-start] log line.

2026-12-22: AC #4 reworded to the approved design of instant-new-thread-start (design Decision 8): a failed start stays as a failed thread with the error, dismissable, instead of being removed. Retry/Edit/message box filed as TASK-450.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #213: https://github.com/jkirsteins/pi-gui/pull/213
<!-- SECTION:FINAL_SUMMARY:END -->
