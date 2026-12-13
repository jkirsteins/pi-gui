---
id: TASK-281.34
title: >-
  Move thread-title generation out of Electron main (40 to 95 ms stall per new
  thread)
status: To Do
assignee: []
created_date: '2026-12-12T22:38:04Z'
updated_date: '2026-12-13T17:21:28Z'
labels:
  - desktop
  - performance
  - driver
dependencies: []
references:
  - TASK-278
  - TASK-281.24
  - TASK-147
parent_task_id: TASK-281
priority: high
type: enhancement
ordinal: 417000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-12 by the TASK-278 designer (lag probe tagging), from 13 full-size scripted workload runs on jk with a fake model provider.

pi-sdk-driver generates a new thread's title in Electron main, not in the runtime utility process. That costs 40 to 95 ms of on-CPU main time per thread start: model setup, synchronous file reads and module compiling. It runs after an `await`, so the lag probe's sections do not cover it and it shows as untagged. It is real lag the user feels, and it is now one of the largest remaining main stalls (main stalls only 165 to 400 ms per whole workload run).

Fix direction: run title generation in the thread's runtime process (where the model and extensions already live since TASK-147), or at least off main, keeping the current title behaviour and fallbacks. Related: TASK-281.24 (the app freezes between Send and a new thread appearing).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Starting a thread runs no title-generation work on Electron main, shown by a lag probe recording with no title-generation stall in main
- [ ] #2 Thread titles are still generated as before, including the fallback when the model call fails
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:21:28Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-281.24, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
