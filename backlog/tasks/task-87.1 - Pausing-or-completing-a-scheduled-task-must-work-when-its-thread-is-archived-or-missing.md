---
id: TASK-87.1
title: >-
  Pausing or completing a scheduled task must work when its thread is archived
  or missing
status: To Do
assignee: []
created_date: '2026-12-06T14:43:36Z'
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
- [ ] #1 update_scheduled_task with only status paused or completed succeeds for a task whose existing-thread target is archived, and the task no longer has a nextRunAt
- [ ] #2 The same status-only update succeeds when the target session is missing from app state
- [ ] #3 Setting status active, or changing the target to an archived or missing thread, is still refused with the existing error
- [ ] #4 update_scheduled_task with session_id but no workspace_id uses the calling thread's workspace, the same way create_scheduled_task does, instead of failing with target.workspaceId must not be empty
- [ ] #5 create_scheduled_task with session_id current binds the task to the calling thread
- [ ] #6 Each case above has a unit test in apps/desktop/tests/unit
<!-- AC:END -->
