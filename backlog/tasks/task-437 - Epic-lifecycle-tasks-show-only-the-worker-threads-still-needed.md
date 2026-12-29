---
id: TASK-437
title: 'Epic: lifecycle tasks show only the worker threads still needed'
status: In Progress
assignee: []
created_date: '2026-12-17T10:18:21Z'
updated_date: '2026-12-17T10:32:27Z'
labels: []
dependencies: []
type: feature
ordinal: 560000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Finished helper threads (research spikes, feasibility runs) and role workers stay in the sidebar under a task until the whole task is archived at Done, so it is hard to see which workers are still active. Separately, one implementer is kept for the whole task, so its context grows through build, PR and review fix rounds.

Goal: only threads a task still needs stay visible, and workers start each phase with clean context where a written handoff exists.

Decisions (user, 2026-12-17):
- Helpers are archived by the app as soon as their final report (or failure/stop notice) reaches their parent.
- Designer and reviewer are archived by the app when the task enters Merge (stage monitor).
- Fresh implementer per phase is in scope as its own subtask (quality: context rot vs lost environment know-how). Only one implementer alive at a time, so the TASK-90 duplicate problem does not return.

Out of scope: child threads outside lifecycle tasks; the explicit-ask rule of the archive_child_threads agent tool; archiving the whole task at Done.

Related tasks: TASK-90 (one thread per role), TASK-430 (archived threads cannot receive messages), TASK-428 (agent unarchive tool).
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: only-needed-workers-visible (all three subtasks in one change, per user 2026-12-17).
<!-- SECTION:NOTES:END -->
