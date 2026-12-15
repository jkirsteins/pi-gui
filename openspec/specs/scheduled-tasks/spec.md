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

The system SHALL refuse to create a task whose existing-thread target is an archived thread, with the error "Cannot bind a scheduled task to an archived thread.", and SHALL create nothing. It SHALL still refuse to make a task active, or to change its target, when the resulting target is an archived or missing thread, with the error "Cannot bind a scheduled task to a missing or archived thread."

#### Scenario: Creating for an archived thread

- **WHEN** an agent calls `create_scheduled_task` with the `session_id` of an archived thread in its workspace
- **THEN** the call fails with "Cannot bind a scheduled task to an archived thread." and no task is added
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "creating a scheduled task for an archived thread is refused"`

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

### Requirement: A scheduled run never reaches an archived thread

When a task comes due, the system SHALL check its existing-thread target and its creating thread. If either is archived, the system SHALL delete the task, deliver nothing, and record no run and no error. If a claimed run's delivery fails and by then the target or the creating thread is archived, the system SHALL delete the task instead of recording a failed run. A task whose target thread is missing, not archived, SHALL keep today's behaviour.

#### Scenario: Due task for an archived thread

- **WHEN** firing due tasks finds an active due task whose target thread is archived, and another active due task with a new-thread target whose creating thread is archived
- **THEN** both tasks are deleted, nothing is delivered, no thread is created, and a task that is not due is unchanged, record for record
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "a due task whose target or creator is archived is deleted and never delivered"`

#### Scenario: Thread archived while the run is being delivered

- **WHEN** a due task is claimed for a thread that is not archived, and the thread is archived before delivery, so the delivery fails with "The target thread is archived."
- **THEN** the task is deleted, and what was saved shows the removal and never held a failed run or an error
- **AND** a run claimed for a live thread is not delivered when the creating thread is archived and its tasks deleted before delivery starts
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "a run refused because its thread was archived deletes the task" && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "a claimed run is not delivered when its creator is archived before delivery"`

### Requirement: Startup removes the schedules of archived threads

When the app starts, once the session catalog is loaded and before the scheduled-task timer is first armed, the system SHALL delete every scheduled task, in any status, whose existing-thread target or creating thread is archived in the session catalog, and SHALL save `scheduled-tasks.json` if it deleted any. It SHALL NOT delete a task because its thread is not found in the catalog.

#### Scenario: Leftovers from an earlier archive

- **WHEN** the app is closed while thread A has a wake-up targeting it and a task with a new-thread target that A created, thread B has a wake-up, and `scheduled-tasks.json` also holds a paused task targeting a session id that is in no catalog; then A is marked archived in `catalogs.json` and the app is started again with the same user data
- **THEN** both of A's tasks are gone from the app state and from `scheduled-tasks.json`, B's wake-up is still active with its next run time unchanged, and the task for the unknown session id is still present and unchanged
- **AND** an existing-thread target is matched by workspace and session id: an archived thread never takes the schedule of a live or unknown thread with the same session id in another workspace
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archived-schedules-removed.spec.ts -g "startup deletes schedules of archived threads and keeps those of unknown threads" && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "startup sweep matches targets by workspace and session, creators by session"`

### Requirement: A scheduled run stopped before its turn starts records nothing

When the start of a scheduled run waits at the turn gate and is withdrawn before the turn begins, for example because the user archived the run's thread, the system SHALL record no run and no error for it. A recurring task SHALL keep the next run time it got when it fired. A one-time task SHALL be completed. A task whose target or creating thread is archived SHALL still be deleted.

#### Scenario: A paused scheduled run whose thread is archived

- **WHEN** the load pause is on, the load is high, thread C's reply is held open so one turn runs and the load floor of 1 starts nothing, a recurring task and a one-time task, both creating a new thread per run, come due, both run threads show "Paused - high load", and the user archives both run threads
- **THEN** neither task has a run or an error, the recurring task is active with the next run time it got when it fired, and the one-time task is completed
- **AND** neither run thread received the task's instruction
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "archiving a paused scheduled run records no run"`
