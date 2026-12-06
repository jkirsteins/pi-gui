---
id: TASK-87.1
title: >-
  Pausing or completing a scheduled task must work when its thread is archived
  or missing
status: Done
assignee: []
created_date: '2026-12-06T14:43:36Z'
updated_date: '2026-12-06T21:28:55Z'
labels:
  - scheduled-tasks
dependencies: []
references:
  - apps/desktop/electron/scheduled-tasks/app-store-scheduled-tasks.ts
  - apps/desktop/electron/scheduled-tasks/scheduled-task-runtime.ts
  - apps/desktop/tests/unit/tool-input-validation.spec.ts
parent_task_id: TASK-87
priority: high
type: bug
ordinal: 87000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in the TASK-87 incident, four update_scheduled_task calls (two from the lead, two from the babysitter) failed to pause or complete "Babysit PR #11" (24d068c0) because its target thread had just been archived. No agent could turn the schedule off. The only remaining path is the user deleting it in the Scheduled view.

Where: updateScheduledTask in apps/desktop/electron/scheduled-tasks/app-store-scheduled-tasks.ts takes `patch.target ?? existing.target` and always checks that the target session exists and is not archived ("Cannot bind a scheduled task to a missing or archived thread."), even when the patch only sets status. The check makes sense for binding a new target or reactivating, not for turning a schedule off.

Related tool problems seen in the same incident, in apps/desktop/electron/scheduled-tasks/scheduled-task-runtime.ts:
- update_scheduled_task with session_id and no workspace_id builds a target with an empty workspace and fails with "target.workspaceId must not be empty". The babysitter did this when retrying.
- create_scheduled_task with session_id "current" fails with "Unknown session: <workspace>:current". prompts/babysitter.md says to target "this thread", and the model guessed "current".
- Agents have no tool to delete a scheduled task; only the UI can (deleteScheduledTask).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 update_scheduled_task with only status paused or completed succeeds for a task whose existing-thread target is archived, and the task no longer has a nextRunAt
- [x] #2 The same status-only update succeeds when the target session is missing from app state
- [x] #3 Setting status active, or changing the target to an archived or missing thread, is still refused with the existing error
- [x] #4 update_scheduled_task with session_id but no workspace_id uses the calling thread's workspace, the same way create_scheduled_task does, instead of failing with target.workspaceId must not be empty
- [x] #5 create_scheduled_task with session_id current binds the task to the calling thread
- [x] #6 Each case above has a unit test in apps/desktop/tests/unit
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced again 2026-12-06 after PR #15 merged. The lead archived the PR #15 babysitter thread (2128fb01-ee2d-4015-b36b-3d90835ab706) first, and only then found its schedule 40a5a5d3-e9c8-401a-9aaf-71e92f3e0c4f ("Babysit PR #15") still active. Setting the schedule to completed and to paused both failed with "Cannot bind a scheduled task to a missing or archived thread." Workaround: restore the thread, complete the schedule, archive the thread again. Leads should also stop a babysitter's schedule before archiving its thread.

Picked up 2026-12-06 as part of OpenSpec change stop-babysitter-after-merge (with all of TASK-87).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Status-only pause or complete works for archived or missing threads; rebind or reactivate is still refused; session_id without workspace_id uses the caller's workspace; session_id current means the calling thread. Unit tests in apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts. Merged in PR #28 (merge commit 478ffd47, 2026-12-06), OpenSpec change stop-babysitter-after-merge (archived 2026-12-06). Each acceptance criterion is covered by a scenario check in openspec/specs (scheduled-tasks, thread-archive, child-thread-control, push-guard, task-stages, role-instructions). All 24 passed in the PR gate and again on the final head. Review notes filed as TASK-155, TASK-156, TASK-157.
<!-- SECTION:FINAL_SUMMARY:END -->
