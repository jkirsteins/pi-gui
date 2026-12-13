---
id: TASK-281.1
title: >-
  Thread open: first open of a thread waits about 0.5 s for a new runtime
  utility process
status: To Do
assignee: []
created_date: '2026-12-10T10:04:37Z'
updated_date: '2026-12-13T17:21:21Z'
labels:
  - desktop
  - performance
  - driver
dependencies: []
references:
  - apps/desktop/electron/runtime/runtime-families.ts
  - apps/desktop/electron/application/app-store.ts
  - TASK-276
  - TASK-147
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 308000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-276 spike. Since TASK-147 each thread is its own runtime family (runtime-families.ts familyFor, about :217 at 77532f58), so the first request for a thread starts a new utility process (ensureProcess :397 -> startProcess :517). That costs about 500 ms before the request itself (about 3 ms) runs. Opening a thread for the first time, or creating a new thread, now waits about 0.5 to 0.9 s.

Measured with the scripted lag workload (size full, 3 runs each, 0e63c1c8 vs 77532f58): the `open-long-threads` phase (8 first opens) took 0.97 s before and 6.48 s after. In ensureSessionReady, getTranscript went from 2-6 ms to about 510 ms. Side effect: the two 250 ms debounced UI state writes per open (applyFastSessionSelection and hydrateSelectedSessionAfterSelection) no longer merge, so ui-state.write rose from 36 to 52-54 per run (+47% per turn).

Fix options: keep one pre-started spare utility process and hand it to the next family (a warm pool of 1, stays inside runtime-families.ts), or load the transcript for display without starting the family process. Raw data: /tmp/t276-out/ (may be gone after a reboot).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the scripted lag workload (size full), the open-long-threads phase takes under 150 ms per opened thread on average
- [ ] #2 ui-state.write calls per full workload run are back to about 36 (within 10%)
- [ ] #3 Creating a new thread does not wait for a utility process to start when a spare one is ready
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:21:21Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-281.24, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
