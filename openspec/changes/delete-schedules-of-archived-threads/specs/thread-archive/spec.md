## MODIFIED Requirements

### Requirement: Archiving stops the thread's work

When the user archives a thread, directly or because an ancestor was archived, the system SHALL stop a run in progress in that thread, drop its queued messages so none is delivered afterwards, and delete its scheduled tasks as the requirement "Archiving deletes the thread's scheduled tasks" says, in the same action.

#### Scenario: Parent archived while its child is busy

- **WHEN** the user archives a parent thread while its child thread is mid-turn, has a queued follow-up message, and is the target of an active scheduled task
- **THEN** the child is archived and idle, the queued follow-up is never delivered to it, and the scheduled task no longer exists in the app state or in `scheduled-tasks.json`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-archive-stops-work.spec.ts -g "archiving a parent stops its running child, drops its queued message and deletes its schedule"`

### Requirement: Unarchiving does not restart scheduled tasks

The system SHALL bring back no scheduled task when a thread is unarchived. The tasks deleted when it was archived stay deleted.

#### Scenario: Unarchive

- **WHEN** the user archives a thread that has an active scheduled task, and then restores it from the sidebar's Archived section
- **THEN** the thread is no longer archived, and no scheduled task targets it or was created by it
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-archive-stops-work.spec.ts -g "unarchiving a thread brings back no schedule"`

## REMOVED Requirements

### Requirement: A schedule paused by an archive records no error

**Reason**: An archive no longer pauses schedules; it deletes them. A deleted task has no error, no run and no next run time to check.

**Migration**: Covered by the added requirement "Archiving deletes the thread's scheduled tasks", whose unit scenario checks that the deletion records nothing and that the deleted task never fires. The unit test "pausing for archived threads records no error and the task does not fire" is replaced by "deleting the schedules of archived threads matches target or creator and records nothing".

## ADDED Requirements

### Requirement: Archiving deletes the thread's scheduled tasks

Whenever a thread is archived, by the user (directly or through an ancestor) or by an agent through `archive_child_threads`, the system SHALL delete, in the same action, every scheduled task in any status whose existing-thread target or creating thread is that thread. It SHALL record no error and no run, save `scheduled-tasks.json`, and leave other threads' tasks unchanged.

#### Scenario: Deleted by target or creator, nothing recorded

- **WHEN** the scheduled-task owner is told that thread A was archived, and it holds an active task targeting A, a completed task targeting A, a paused task with a new-thread target created by A, and an active task targeting thread B created by B
- **THEN** only the task for B remains, the tasks list is saved exactly once, no run or error is added to the task for B, and firing due tasks afterwards delivers nothing to A
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "deleting the schedules of archived threads matches target or creator and records nothing"`

#### Scenario: User archive removes the schedules a thread created

- **WHEN** thread A creates a scheduled task with a new-thread target (no `session_id`), thread B has a wake-up of its own, and the user archives A from the sidebar
- **THEN** the task A created is gone from the app state and from `scheduled-tasks.json`, the Scheduled view's All tab shows no row with its title, and B's wake-up is still active
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archived-schedules-removed.spec.ts -g "archiving a thread deletes the schedules it created"`

#### Scenario: Agent archive

- **WHEN** a parent's child thread has finished its run and has an active wake-up targeting it, and the parent calls `archive_child_threads` for that child
- **THEN** the tool reports the child archived, and the wake-up is gone from the app state and from `scheduled-tasks.json`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archived-schedules-removed.spec.ts -g "archive_child_threads deletes the archived child's schedules"`

### Requirement: Only the user's own message can wake an archived thread

The system SHALL refuse every message to an archived thread that is not the user's own composer send (scheduled runs, `send_message_to_thread`, child notices, any other agent or background delivery). A refused message SHALL NOT be sent or queued, start a run, or unarchive the thread, also when the archive lands after the sender's check. The user's own send SHALL still restore the thread, as before.

#### Scenario: An archive that lands while a background send waits is not undone

- **WHEN** the driver is given a message that is not marked as the user's own send, for an idle session while a reload of that session is in flight, the session is archived before the reload finishes, and the reload then finishes
- **THEN** the send fails with "The target thread is archived.", the session is still archived, and no prompt reached the session
- **AND** the same holds when the archive lands after the send passed its first check and before the prompt is given to pi, when the session is being reopened from the catalog while the archive is written (the catalog keeps the archive), and when the message text names a registered extension command (only a card button's explicit extension command is exempt); and when the archive is written to the catalog alone while a reopen of that session starts, when a queued follow-up is waiting for an earlier queue step, and a refused send leaves a Stop that came meanwhile in place; and the last archived check and the hand-over to pi (prompt, queue, or shell command) are one synchronous step with nothing awaited between them; a queued message that is not the user's is checked again just before it reaches pi, and none starts in a thread that was archived, including one whose start is saving while the archive lands; a shell command that is not the user's is refused with the error "The target thread is archived." before any extension hook sees it and again before it runs, and records no result; and a refused send leaves a config change that came meanwhile in place
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "an archive that lands while a send that is not the user's waits is not undone" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "an archive that lands after the guard but before the prompt stops a send that is not the user's" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a cold reopen does not overwrite an archive written while the runtime was being built" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a message that is not the user's cannot name an extension command to reach an archived session" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a cold archive that commits while a reopen is starting is seen by the reopen" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "an archive that lands while a queued send waits for an earlier queue step stops it" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a refused send does not undo a Stop that came while it was being saved" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a reopen that fails after building the runtime releases the lease and the runtime" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "the last archived check and the hand-over to pi are one synchronous step" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a refused send leaves a config change that came while it was being saved" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a new queued message that is not the user's is checked again just before it reaches pi" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a message already queued does not start in a thread that was archived" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a shell command that is not the user's is refused, with no extension hook and no recorded result, when the thread is archived while it is being saved" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a shell command that is not the user's does not run when the thread is archived during its extension hook" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a shell command from the user still runs in a thread it restores" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a queued message that starts a turn is checked again after its save, and an archive during the save stops it"`

#### Scenario: A non-user message cannot be queued on an archived thread

- **WHEN** the driver is asked to queue a new message that is not marked as the user's own send, for a running session that is archived
- **THEN** the call fails with "The target thread is archived.", the session is still archived, and its queue is unchanged
- **AND** a late queue replacement for an archived session that reuses the id of a message Stop cleared is refused too, whether or not it is marked as the user's own send, and nothing is started
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a queued message that is not the user's is refused for an archived session" && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a late queue replacement that reuses an accepted id cannot restart a stopped archived thread"`

#### Scenario: The user's own send still restores an archived thread

- **WHEN** the driver is given a message marked as the user's own send for an idle archived session, and a new queued message marked the same way for a running archived session
- **THEN** both sessions are no longer archived, the prompt reaches the first, and the second's queue holds the message
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/archived-send-guard.test.mts "a send from the user still brings a thread back from the archive"`

#### Scenario: The app never unarchives a thread for an agent's message

- **WHEN** a message that is not the user's own submit is delivered, through the agent message path and through the background delivery path, to a thread that the app state shows as archived, once while idle and once while running
- **THEN** each delivery fails with "The target thread is archived.", and the driver is never asked to unarchive, send or queue anything for that thread
- **AND** when the same deliveries go to a thread that is not archived, no send or queue call the driver receives is marked as the user's own send, while the user's own composer submit is marked that way
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archived-thread-delivery.spec.ts -g "agent and background messages never unarchive a thread" && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archived-thread-delivery.spec.ts -g "only the user's own composer submit is marked as the user's"`

#### Scenario: send_message_to_thread names an archived thread

- **WHEN** thread B is archived, and thread A calls `send_message_to_thread` with B's thread id
- **THEN** the tool returns an error and does not report the message as sent or queued, B is still archived and idle, and the model server receives no agent request for B at all, whatever its text (requests are attributed by the session pi names in them, never by their text), including after a later message to another live thread has gone through the same path and that thread is idle again
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archived-schedules-removed.spec.ts -g "send_message_to_thread to an archived thread is refused"`
