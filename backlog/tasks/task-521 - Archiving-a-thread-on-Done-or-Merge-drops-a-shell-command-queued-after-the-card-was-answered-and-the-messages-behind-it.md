---
id: TASK-521
title: >-
  Archiving a thread on Done or Merge drops a shell command queued after the
  card was answered, and the messages behind it
status: To Do
assignee: []
created_date: '2026-12-28T06:17:55Z'
labels:
  - desktop
  - lifecycle
  - bug
dependencies: []
priority: medium
type: bug
ordinal: 731000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found during the design of TASK-349 (epic TASK-473), reproduced by its designer in the real app. After the user picks "Done and archive" on a task's Done card, the agent's run goes on for a moment and the app archives the thread when the run ends. In that moment the user can still queue:
- a normal message: the agent answers it, then the thread is archived (correct);
- a shell command (`!command`): lost, it never runs;
- a normal message behind a shell command: lost, the agent never gets it.
"Lost" means not in the queue, the draft or the transcript, also after the thread is restored. "Merge and archive" on the merge card uses the same archive code, so it likely has the same problem (not run). Rare, but it silently deletes what the user typed. It existed before TASK-349.
Scope: anything queued after the card was answered either runs before the archive or is kept (in the restored thread's queue or draft) with a visible note. Not in scope: changing when Done or Merge archive a thread.
Related tasks: TASK-349, TASK-128 (archiving a thread family stops running threads).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A shell command queued after Done and archive was picked either runs before the archive or is kept in the restored thread
- [ ] #2 A normal message queued behind it is not lost
- [ ] #3 The same holds for Merge and archive
<!-- AC:END -->
