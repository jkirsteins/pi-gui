---
id: TASK-473.38
title: >-
  After an extension switches a thread's branch, the open thread updates on
  screen at once (not only at the next reload)
status: To Do
assignee: []
created_date: '2026-12-30T14:10:59Z'
labels:
  - desktop
  - transcript
  - extensions
dependencies: []
parent_task_id: TASK-473
priority: low
type: bug
ordinal: 783000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: cut from TASK-473.35 (PR #324) on 2026-12-30 by the workflow lead. TASK-473.35 saves every branch switch, including an extension's, to the session file, so the right branch shows after the next reload or restart and the model gets the right context. The live on-screen replacement right after an extension's switch was dropped: four review rounds each found a new ordering bug there (a message or reply arriving during the switch lost or kept on the wrong side), and the proposed mechanism (settled message ids, handled ids, queue waits, a per-call mark) was large with open points. See TASK-473.35's design.md Decision 3 for the full analysis and rejected options.
Scope: after an extension's command switches the branch, the open thread shows the chosen branch at once on desktop and phone, without losing or duplicating a message or reply that arrives during the switch. Related: TASK-473.37, TASK-473.36.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After an extension's branch switch, the open thread shows the chosen branch within 150 ms while the command still runs
- [ ] #2 A message or reply that arrives during the switch is neither lost nor shown on the wrong branch, proven by tests with the real driver
<!-- AC:END -->
