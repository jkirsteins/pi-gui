---
id: TASK-473.38
title: >-
  After an extension switches a thread's branch, the open thread updates on
  screen at once (not only at the next reload)
status: To Do
assignee: []
created_date: '2026-12-30T14:10:59Z'
updated_date: '2026-12-30T14:36:37Z'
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-30 from the TASK-473.35 lead. Measured gap after TASK-473.35: after an extension's switch the open thread keeps the old branch after a plain thread switch and after the next message. It is corrected when the window regains focus while the thread is idle, by a restart, and (from the code) by the user's own /tree, /compact or /reload. The model gets the chosen branch all the time.
Saved work: live-update-spike.patch (226 lines) in openspec/changes/persist-tree-branch-switch/ of TASK-473.35 (after its archive: openspec/changes/archive/<date>-persist-tree-branch-switch/). It applies on commit 508012422, not on the final code. The review probes are not saved.
Mechanism tried: when pi installs the branch, a hidden extension that runs before all other session_tree handlers queues an event with the saved transcript and the ids of settled messages (saved on any branch, or taken by an extension's input handler; refused ones not listed). The app replaces its rows and keeps only its own message rows whose id is not listed, so every direct message needs an id. No times compared. Only an extension's switch sends the event; the user's /tree waits for older events before it returns.
Cases a solution must pass: a reply started by a session_tree handler; messages sent before, during and after the switch, and queued ones; handled messages; refused messages sent again with the same id; a late error row; overlapping switches; a reload of extensions during a switch; an extension's switch followed by the user's /tree.
Still open in the spike: the app's own notes go at a switch; an old handled message can stay if the driver reopens the thread; a handled id sent again after the list was taken loses its row until a reload; failed rows kept on purpose stay; another program's rows can go if the event is late.
<!-- SECTION:NOTES:END -->
