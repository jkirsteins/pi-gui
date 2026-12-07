---
id: TASK-187
title: Pause running threads when machine load is high to keep throughput optimal
status: To Do
assignee: []
created_date: '2026-12-06T23:31:26Z'
updated_date: '2026-12-07T11:04:54Z'
labels:
  - scheduling
  - performance
  - threads
dependencies: []
priority: high
type: feature
ordinal: 0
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
- [ ] #1 When system load is above a configurable threshold, pi-gui stops starting new turns for lower-priority threads and holds them in a visible paused state
- [ ] #2 Paused threads resume automatically once load stays below the threshold for a set period, with no lost messages or turns
- [ ] #3 The thread the user is currently viewing or typing in is never auto-paused
- [ ] #4 The sidebar and thread header show a clear paused-for-load state, and the user can resume a thread manually
- [ ] #5 Threshold and behaviour (on/off, limits) are configurable in Settings
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-07: decided while scoping TASK-147 (pi runtime per thread family). The concurrency cap belongs here, not in the process model: a cap on turns running at once (for example 5), counted across all thread families, configurable; threads over the cap show a visible 'Waiting for a free slot' indicator. Load-based throttling on top later. Reason: machine load comes mostly from tool child processes (tests, builds), not pi's own event loop, so capping pi processes would not cap load.
<!-- SECTION:NOTES:END -->
