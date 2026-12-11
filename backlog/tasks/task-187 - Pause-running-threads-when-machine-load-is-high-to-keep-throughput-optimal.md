---
id: TASK-187
title: Pause running threads when machine load is high to keep throughput optimal
status: Done
assignee: []
created_date: '2026-12-06T23:31:26Z'
updated_date: '2026-12-11T13:47:20Z'
labels:
  - scheduling
  - performance
  - threads
dependencies: []
parent_task_id: TASK-281
priority: high
type: feature
ordinal: 250
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Very high priority (user request, 2026-12-07).

Problem: with many threads running at once (leads, implementers, reviewers across several projects), the machine gets overloaded. Observed: load average about 550 on macOS. Effects seen in the "iOS Swipe Multiplayer Prototype" thread (ragetetris): commit hooks failed on test timeouts (heavy bot tests took 54 s for one file), not because of the change itself; agents then spend turns diagnosing load, retrying commits and sleeping (e.g. `sleep 900`), which wastes more time and tokens. Total throughput drops when everything runs at once.

Want: pi-gui watches system load and, when it is high, pauses some threads (lets them finish or holds them at a safe point, then queues the next turn) and resumes them when load drops, so the set of running threads stays at the level of best overall efficiency rather than maximum parallelism.

Open questions for whoever picks this up:
- Signal: load average vs. CPU count, memory pressure, or both; thresholds and hysteresis so threads do not flap.
- Where to pause: between turns / before the next tool call (safe) vs. suspending child processes (risky for running tests, simulators, dev servers).
- Who is paused first: lower-priority roles (reviewers, babysitters, background scheduled tasks) before leads and implementers; never the thread the user is looking at or typing in.
- Load caused by processes outside pi-gui (simulators, builds started by bash tools) should still count.
- UI: show a clear "Paused - high load" state in the sidebar and thread header, with a manual "resume anyway" override.
- Optionally a cap on concurrent running threads as a simpler first step.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When system load is above a configurable threshold, pi-gui stops starting new turns for lower-priority threads and holds them in a visible paused state
- [x] #2 Paused threads resume automatically once load stays below the threshold for a set period, with no lost messages or turns
- [x] #3 The thread the user is currently viewing or typing in is never auto-paused
- [x] #4 The sidebar and thread header show a clear paused-for-load state, and the user can resume a thread manually
- [x] #5 Threshold and behaviour (on/off, limits) are configurable in Settings
- [x] #6 A configurable cap limits how many turns run at once across all threads; a thread over the cap shows 'Waiting for a free slot' and starts when a slot frees, with no lost messages
- [x] #7 Idle threads and threads waiting for the user do not count against the cap
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-07: decided while scoping TASK-147 (pi runtime per thread family). The concurrency cap belongs here, not in the process model: a cap on turns running at once (for example 5), counted across all thread families, configurable; threads over the cap show a visible 'Waiting for a free slot' indicator. Load-based throttling on top later. Reason: machine load comes mostly from tool child processes (tests, builds), not pi's own event loop, so capping pi processes would not cap load.

2026-12-07: more context from scoping TASK-147 (OpenSpec change `pi-runtime-process`):
- Related tasks: TASK-147 moves pi out of Electron's main process, with one pi runtime process per thread family (a root thread plus every thread it started; a lead and its workers share a process). TASK-204 adds pending/progress states to every UI action. This task does not depend on either: every turn starts through main (sendUserMessage, orchestration, scheduled tasks), so the cap and pause decision can live in main whatever the process layout. After TASK-147, a whole family is a natural unit to pause.
- Rejected as a load control: a fixed pool of pi processes, or spawning pi processes based on CPU. pi's own process mostly waits on model APIs. The load (about 550 seen) comes from tool child processes: tests, builds, simulators. Throttle turns, not processes.
- Count running turns, not open threads. A thread that is idle or waiting for the user (for example a lead that ended its turn while waiting for a worker report) must not hold a slot, or slots run out while nothing is working.
- Deadlock risk: if a running turn waits inside the turn for another thread that is queued behind the cap, neither moves. Today leads end their turn instead of polling, but check gate runs (set_stage runs long Verified-by commands) and any in-turn waits before relying on that.
- Load signal: count the descendant processes pi-gui started (tool children), not only pi's own processes, plus system load from outside pi-gui as the description already says.
- UI rule from the user: 'blocked' means freeze (never acceptable) or wait (acceptable only with a visible indicator such as 'Waiting for a free slot' or 'Paused - high load'). Never leave a queued or paused thread looking idle.
- Checks: no wall-clock or real-load thresholds, since they flake under exactly the load this task handles. Inject the load signal and the slot count through a test hook, and assert queue, pause and resume states deterministically.

2026-12-10: picked up by the TASK-281 epic workflow as OpenSpec change `turn-slots-and-load-pause`. User decisions: a message the user sends from the composer (and a manual 'resume anyway') always starts at once, even over the cap, but its turn counts toward the cap. Defaults: turn cap on at 5; load pause shipped but off by default (when turned on: pause above 2.0 load per core, resume after 60 s below 1.5 per core). Memory pressure left out of this version.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #82 (OpenSpec change turn-slots-and-load-pause, archived; new specs turn-slots and load-pause, additions to user-questions and scheduled-tasks).

- A turn gate in Electron main limits agent turns running at once (default 5, on). Threads over the limit show "Waiting for a free slot". Idle threads and threads with an open question hold no slot. The user's own sends and "Resume anyway" always start but count.
- Opt-in load pause (off by default): while 1-min load per core is >= 2.0, scheduled runs, reviewers and babysitters do not start their next turn and show "Paused - high load". They resume after 60 s below 1.5. Leads and implementers are never held by load. A paused thread the user opens stays paused until load drops or Resume anyway.
- Two layers: the gate never changes a thread's own status or queue; held starts wait at the gate. create_child_thread and send_message_to_thread return "waiting" instead of blocking in-turn.
- Settings page "Agent turns". Load, clock and limit are injected through test hooks; no timing-based checks.
- Also fixed: driver snapshots no longer undo queue writes (lost follow-ups), text prompts keep typed text across state updates, a withdrawn scheduled run records nothing, parent Stop drops a child's held start.
<!-- SECTION:FINAL_SUMMARY:END -->
