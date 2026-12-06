---
id: TASK-87.2
title: Archiving a thread stops its run, its queued messages and its scheduled tasks
status: Done
assignee: []
created_date: '2026-12-06T14:43:36Z'
updated_date: '2026-12-06T21:28:56Z'
labels:
  - scheduled-tasks
  - ux
dependencies: []
references:
  - apps/desktop/electron/workspace/app-store-workspace.ts
  - apps/desktop/electron/workspace/archive-family.ts
  - packages/pi-sdk-driver/src/session-supervisor.ts
  - apps/desktop/electron/scheduled-tasks/app-store-scheduled-tasks.ts
parent_task_id: TASK-87
priority: high
type: bug
ordinal: 88000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in the TASK-87 incident the user archived the lead from the sidebar at 14:39:33, and the archive cascaded to the still running babysitter (TASK-56 behaviour). The archived babysitter then ran two more turns, at 14:39:47 and 14:39:53, for follow-ups queued before the archive. Its scheduled wake-up 24d068c0 stayed active, and no agent could turn it off (see the sibling subtask). At its next fire, claimDueScheduledTasks fails with "Scheduled task target thread is missing or archived." and pauses it with lastError set, so the user sees an error for a task they meant to finish. "Babysit PR #2" (5d5bfc86) already shows this.

Where: archiveSession in apps/desktop/electron/workspace/app-store-workspace.ts (user-level archive, children first) calls driver.archiveSession, which in packages/pi-sdk-driver/src/session-supervisor.ts only calls updateArchivedState. Nothing aborts the run, clears queuedMessages, or touches scheduled tasks. In contrast, the agent-level archiveSessionIfIdle refuses busy threads.

Decision for design: whether unarchiving a thread turns its scheduled tasks back on, or leaves them paused for the user. Leaving them paused is the safer default. This overlaps TASK-70 acceptance criterion 5 ("No thread is left running or waiting after the archive"); one change should satisfy both.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When the user archives a thread, directly or as a descendant, a run in progress in that thread is stopped and no queued message is delivered to it afterwards
- [x] #2 In the same action, every active scheduled task with an existing-thread target on an archived thread is paused, with no lastError and no failed run recorded
- [x] #3 A scheduled task whose target was archived never records the error Scheduled task target thread is missing or archived for that archive
- [x] #4 Unarchiving a thread does not reactivate its scheduled tasks without the user
- [x] #5 An Electron test archives a parent while its child is mid-turn with a queued follow-up and a scheduled task, then asserts the child is idle, the follow-up was not delivered and the schedule is paused
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up 2026-12-06 as part of OpenSpec change stop-babysitter-after-merge (with all of TASK-87).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
User archive (direct or cascaded) stops the run, drops queued messages and pauses the thread's schedules without lastError; unarchive leaves them paused. Tests: apps/desktop/tests/core/thread-archive-stops-work.spec.ts and a unit test. Merged in PR #28 (merge commit 478ffd47, 2026-12-06), OpenSpec change stop-babysitter-after-merge (archived 2026-12-06). Each acceptance criterion is covered by a scenario check in openspec/specs (scheduled-tasks, thread-archive, child-thread-control, push-guard, task-stages, role-instructions). All 24 passed in the PR gate and again on the final head. Review notes filed as TASK-155, TASK-156, TASK-157.
<!-- SECTION:FINAL_SUMMARY:END -->
