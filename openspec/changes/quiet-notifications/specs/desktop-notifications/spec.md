## Purpose

Decides which events in which threads produce an operating-system notification, so the user is notified only when work is done or they are expected to act, and only by the thread that talks to them.

## ADDED Requirements

### Requirement: A finished run sends no notification

The app SHALL NOT send a notification when a run ends normally, in any thread, whatever its lifecycle role.

#### Scenario: A finished run in a background thread without a role sends nothing

- **WHEN** in a project without the lifecycle, thread A's run ends with a normal reply while the user has thread B selected
- **THEN** 5 seconds after the run ends the notification log holds no entry for thread A
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a finished run in a background thread without a role sends nothing"`

### Requirement: A thread without a role notifies for failures and dialogs

A thread with no lifecycle role that is not being viewed SHALL send one notification when its run fails, carrying the error message, and one when it opens a dialog (confirm, select, input) or shows a warning or error notice, carrying the dialog title or notice text.

#### Scenario: A failed run without a role notifies

- **WHEN** in a project without the lifecycle, thread A's run fails with an error while the user has thread B selected
- **THEN** the notification log holds exactly one entry for thread A, and it contains the error message
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a failed run without a role notifies"`

#### Scenario: A dialog without a role notifies

- **WHEN** in a project without the lifecycle, thread A opens a confirm dialog titled "Needs your approval 4D" while the user has thread B selected
- **THEN** the notification log holds exactly one entry for thread A, and it contains "Needs your approval 4D"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a dialog without a role notifies"`

### Requirement: Worker threads never notify

A thread with a lifecycle worker role (any role other than lead) SHALL NOT send any notification: not for a finished run, a failed run, a dialog or a notice. Its dialogs SHALL still appear in the worker thread. This SHALL still hold after the app restarts.

#### Scenario: A worker's finished run sends nothing

- **WHEN** a lead calls `create_child_thread` with a brief starting "Role: implementer | Effort: low | Task: Quiet task", and the worker's run ends with a normal reply while the lead is selected
- **THEN** 5 seconds after the worker's run ends the notification log holds no entry for the worker thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a worker's finished run sends nothing"`

#### Scenario: A worker's failed run sends nothing

- **WHEN** a worker thread briefed as "Role: implementer" has its run fail with a model error while the lead is selected
- **THEN** 5 seconds after the failure the notification log holds no entry for the worker thread
- **AND** the lead's transcript holds a "[Worker run ended]" notice with `Status: failed`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a worker's failed run sends nothing"`

#### Scenario: A worker's dialog sends nothing but stays in the worker thread

- **WHEN** a worker thread briefed as "Role: reviewer" opens a confirm dialog titled "Worker dialog 6H" while the lead is selected
- **THEN** 5 seconds later the notification log holds no entry for the worker thread
- **AND** the app state lists a pending dialog titled "Worker dialog 6H" for the worker thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a worker's dialog sends nothing but stays in the worker thread"`

#### Scenario: A worker stays silent after a restart

- **WHEN** a worker thread briefed as "Role: implementer" has finished its run, the app is quit and started again with the same data, the worker thread's session is loaded again, and it then shows an error notice "Worker notice 8J" while the lead is selected
- **THEN** 5 seconds later the notification log holds no entry for the worker thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a worker stays silent after a restart"`

### Requirement: The lead notifies only when the user is expected to act

A lead thread SHALL notify for its dialogs (including `ask_user` and the stage approval and archive offer cards), for its warning and error notices, and for its failed runs. It SHALL NOT notify when a turn simply ends.

#### Scenario: A lead turn that ends sends nothing

- **WHEN** a lead thread in stage build ends a run with a normal reply while the app window is hidden
- **THEN** 5 seconds after the run ends the notification log holds no entry for the lead thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead turn that ends sends nothing"`

#### Scenario: A lead question notifies once

- **WHEN** a lead thread in stage discuss calls `ask_user` with the question "Pick one 2F?" while the app window is hidden
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains "Pick one 2F?"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead question notifies once"`

#### Scenario: A lead error notice notifies

- **WHEN** a lead thread in stage build shows an error notice "Usage limit 5K" while the app window is hidden
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains "Usage limit 5K"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead error notice notifies"`

#### Scenario: A lead failure notifies

- **WHEN** a lead thread in stage build has its run fail with a model error while the app window is hidden
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains the error message
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead failure notifies"`

#### Scenario: A finished task notifies once through its archive offer

- **WHEN** a lead thread whose task state is in stage done ends a run while the app window is hidden, and the archive offer card appears
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains "Archive this thread"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a finished task notifies once through its archive offer"`

### Requirement: The lead notifies once when the pull request waits for a merge

When a lead's run ends and its task is in stage monitor, and the lead has not yet notified for this entry into monitor, the app SHALL send one notification whose title is the lead thread's title and whose body names the task and says the pull request is ready to merge. Later runs in the same stage SHALL NOT notify again. It SHALL follow the "Needs input or approval" setting.

#### Scenario: Reaching monitor notifies once

- **WHEN** a lead thread whose task state is stage monitor with task name "Quiet task" ends two runs in a row while the app window is hidden
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains "Quiet task" and "ready to merge"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "reaching monitor notifies once"`

#### Scenario: The monitor notification follows the attention setting

- **WHEN** "Needs input or approval" is turned off in Settings, and a lead thread whose task state is stage monitor ends a run while the app window is hidden
- **THEN** 5 seconds after the run ends the notification log holds no entry for the lead thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "the monitor notification follows the attention setting"`

#### Scenario: No monitor notification for the thread the user is viewing

- **WHEN** a lead thread whose task state is stage monitor ends a run while it is the selected thread in a focused, visible window
- **THEN** 5 seconds after the run ends the notification log holds no entry for the lead thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "no monitor notification for the thread the user is viewing"`

### Requirement: The lifecycle plugin owns the notification policy

The lifecycle plugin SHALL decide which threads are silent and when the lead's monitor notification is sent. The desktop notification manager SHALL only apply a per-thread silence and a requested notification body, and SHALL contain no lifecycle role or stage names.

#### Scenario: The plugin's decision covers every role and stage

- **WHEN** the plugin's notification decision is asked for each role (lead, implementer, reviewer, babysitter, verifier) and, for the lead, each stage with and without an earlier monitor notification
- **THEN** every worker role is silenced, the lead is not silenced, and only a lead in stage monitor that has not notified for it gets a notification body, which names the task
- **Verified by:** `node --test --test-name-pattern "notification decision covers every role and stage" plugins/lifecycle/test/notifications.test.ts`

#### Scenario: The notification manager knows no roles or stages

- **WHEN** the notification manager source is searched for the words lead, implementer, reviewer, babysitter, verifier, monitor and stage
- **THEN** none of them appears
- **Verified by:** `sh -c '! grep -n -w -i -E "lead|implementer|reviewer|babysitter|verifier|monitor|stage" apps/desktop/electron/platform/notification-manager.ts'`

### Requirement: Settings offer no finished-run notification

The notification settings SHALL offer "Background failures" and "Needs input or approval" and no "Background completion" toggle. Saved preferences that still contain a background completion value SHALL load, keeping the other two values.

#### Scenario: Settings show two notification toggles

- **WHEN** the user opens the notifications section of Settings
- **THEN** checkboxes labelled "Background failures" and "Needs input or approval" are visible and no element labelled "Background completion" exists
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "settings show two notification toggles"`

#### Scenario: Old saved preferences still load

- **WHEN** persisted preferences `{ backgroundCompletion: true, backgroundFailure: false, attentionNeeded: true }` are loaded
- **THEN** the loaded preferences are exactly `{ backgroundFailure: false, attentionNeeded: true }`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/notification-preferences.spec.ts --grep "old saved preferences still load"`
