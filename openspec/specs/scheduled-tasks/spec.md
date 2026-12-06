# scheduled-tasks Specification

## Purpose

Lets agents and the app turn scheduled tasks off reliably, and makes the scheduled-task tools pick the intended thread without the agent having to know ids it cannot see.

## Requirements

### Requirement: A scheduled task can always be turned off

The system SHALL let an update that only sets the status to paused or completed succeed whatever the state of the task's thread, including when that thread is archived or no longer exists. Afterwards the task SHALL have no next run time.

#### Scenario: Thread archived

- **WHEN** an agent calls `update_scheduled_task` with only `status: "paused"` or `status: "completed"` for a task whose existing-thread target is archived
- **THEN** the call succeeds, the task has the new status and no next run time, and no error is shown
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "a status-only pause or complete works when the target thread is archived"`

#### Scenario: Thread missing

- **WHEN** an agent calls `update_scheduled_task` with only `status: "paused"` for a task whose existing-thread target is no longer in the app
- **THEN** the call succeeds and the task is paused with no next run time
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "a status-only pause works when the target thread is missing"`

### Requirement: A scheduled task is never bound to an archived or missing thread

The system SHALL still refuse to make a task active, or to change its target, when the resulting target is an archived or missing thread, with the error "Cannot bind a scheduled task to a missing or archived thread."

#### Scenario: Reactivating or rebinding

- **WHEN** an agent sets `status: "active"` on a task whose target thread is archived, or changes a task's target to an archived or missing thread
- **THEN** the call fails with "Cannot bind a scheduled task to a missing or archived thread." and the task is unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "reactivating or rebinding to an archived or missing thread is still refused"`

### Requirement: The scheduled-task tools default to the calling thread's workspace and accept current

The system SHALL treat `session_id` without `workspace_id` in `update_scheduled_task` as a thread in the calling thread's workspace, as `create_scheduled_task` already does. In both tools, `session_id: "current"` SHALL mean the calling thread.

#### Scenario: Update with a session id only

- **WHEN** an agent calls `update_scheduled_task` with a `session_id` of a thread in its own workspace and no `workspace_id`
- **THEN** the task's target becomes that thread, and the call does not fail with "target.workspaceId must not be empty"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "update tool with session_id and no workspace_id uses the calling thread's workspace"`

#### Scenario: Current thread

- **WHEN** an agent calls `create_scheduled_task` with `session_id: "current"`, and then `update_scheduled_task` with `session_id: "current"`
- **THEN** both bind the task to the calling thread, and neither fails with "Unknown session"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "session_id current binds the calling thread in create and update"`
