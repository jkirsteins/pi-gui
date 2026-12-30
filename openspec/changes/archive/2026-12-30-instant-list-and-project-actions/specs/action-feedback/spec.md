## ADDED Requirements

### Requirement: Archive and restore of a script run show their result at once

Archive and Restore on a script run's row SHALL move the row to or from the Archived section at once, with no pending indicator. On failure the row SHALL go back to where it was with the error under it. A run row SHALL show the error of its own failed actions under it.

#### Scenario: A held archive and restore of a run move its row at once

- **WHEN** a script run has ended, main's run archive handler is held, and the user clicks Archive on its row
- **THEN** within 150 ms the run is listed only in the Archived section, and its row has no status whose name starts with "Archiving"
- **AND** after the release it is still listed only there
- **WHEN** the handler is held again and the user clicks Restore on the row
- **THEN** within 150 ms the run is listed under its project and not in the Archived section, and it stays there after the release
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "a held archive and restore of a run move its row at once"`

### Requirement: A failed list or project action puts the old row back with its error

When a mark as read, a project removal, a worktree removal, or a run archive or restore fails, the list and the selection SHALL show what they showed before the click, with the error under the row it was started on.

#### Scenario: Failed list and project actions restore the row and show the error

- **WHEN** the app has two projects, with a thread of the second one selected, an unread thread, an ended script run, a running script run, and the folder row of a worktree whose own project was removed
- **AND** in turn, main's handler for mark as read, run archive, remove project (the project of the selected thread) and remove worktree is held and set to fail with "forced <action> failure", the user starts the action and confirms its question if it has one, and the handler is released
- **THEN** each result shows before the release: the thread is read, the run is archived, the project's row is gone and another project is selected, the worktree's row is gone
- **AND** after each release the old row shows again as it was, with an alert containing that action's error under it
- **AND** after the failed project removal, the thread that was selected before is selected again
- **WHEN** the ended run is archived, main's run archive handler is held and set to fail with "forced restore failure", the user clicks Restore on its row, and the handler is released
- **THEN** the run is listed under its project before the release, and after it only in the Archived section, with an alert containing "forced restore failure" under it
- **WHEN** main's run stop handler is set to fail with "forced stop failure" and the user clicks Stop on the running run's row
- **THEN** the row still shows the run as running, with an alert containing "forced stop failure" under it
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "failed list and project actions restore the row and show the error"`

### Requirement: Scheduled task actions show their result on the task row

Pause, Resume and Delete SHALL show their result in the scheduled task list at once, with no pending indicator: the row shows as paused or active, or is gone. A pending action's menu item SHALL be disabled. On failure the old row SHALL show again with the error directly under it. "Create with pi" ("Starting interview...") SHALL show its indicator next to the Create button and its error under the view header.

#### Scenario: A held pause, resume and delete show their result at once, and their failures and a failed Create with pi show where they started

- **WHEN** a daily scheduled task is active, main's update handler is held, and the user chooses Pause in the task's row menu
- **THEN** within 150 ms the row shows "Paused" and no next run, it has no status whose name starts with "Pausing", its reopened menu's status item is disabled, and main's update handler has been called exactly once
- **AND** after the release the row still shows "Paused"
- **WHEN** the update handler is held again and the user chooses Resume
- **THEN** within 150 ms the row no longer shows "Paused" and has no status whose name starts with "Resuming", and after the release it shows its next run
- **WHEN** the user pauses the task again, the update handler is held and set to fail with "forced resume failure", the user chooses Resume, and the handler is released
- **THEN** the row did not show "Paused" before the release, and after it shows "Paused" again with an alert containing "forced resume failure" directly under it
- **WHEN** the user chooses Resume again with the handler working
- **THEN** the row shows its next run and no alert
- **WHEN** the update handler is held and set to fail with "forced pause failure", the user chooses Pause, and the handler is released
- **THEN** the row showed "Paused" before the release, and after it shows its next run again with an alert containing "forced pause failure" directly under it
- **WHEN** the delete handler is held and set to fail with "forced delete failure", the user chooses Delete, and the handler is released
- **THEN** the row was gone within 150 ms of the choice, and after the release it is listed again with an alert containing "forced delete failure" directly under it
- **WHEN** main's interview handler is held and set to fail with "forced interview failure", the user chooses "Create with pi" in the Create menu and opens the Create menu again, and the handler is released
- **THEN** while it is held the Create button has `aria-busy="true"` and is followed by a status whose name starts with "Starting interview", the reopened menu's "Create with pi" item is disabled, and the handler has been called exactly once
- **AND** after the release an alert containing "forced interview failure" is shown directly under the view header
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "a held pause, resume and delete show their result at once, and their failures and a failed Create with pi show where they started"`

### Requirement: The fork dialog closes once the fork is listed

The fork dialog's "Fork thread" button SHALL run through the action helper. Main SHALL answer as soon as it has listed the starting fork, and the dialog SHALL then close. While main has not answered, the button SHALL be disabled and show "Forking". Only when main refuses before it lists the fork SHALL the dialog stay open and show the error in its error area (`fork-modal-error`).

#### Scenario: A fork that main refuses before it starts keeps the dialog open with its error

- **WHEN** the user opens the fork dialog from an assistant message, main's `forkThread` handler is held and set to fail with "forced fork failure", and the user clicks "Fork thread"
- **THEN** the confirm button is disabled and contains "Forking" while main has received one fork call and answered none
- **WHEN** the handler is released
- **THEN** the dialog is still open, its error area contains "forced fork failure" and not "Error invoking remote method", and the confirm button is enabled
- **AND** the sidebar has no new thread and no starting thread
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/fork-from-message.spec.ts -g "a fork that main refuses before it starts keeps the dialog open with its error"`

### Requirement: Thread row actions show progress or their result on the row

Thread rename ("Renaming..."), pin ("Pinning...") and unpin ("Unpinning...") SHALL use the shared action lifecycle and show their pending indicator and inline error on the thread's sidebar row. Archive, restore and mark as read SHALL use the shared action lifecycle and show their inline error on the thread's sidebar row, but SHALL show no pending indicator: they show their result at once.

#### Scenario: A thread marked as read shows as read at once

- **WHEN** main's mark-read handler is held and the user chooses "Mark as read" for an unread thread
- **THEN** within 150 ms the thread's row shows no unread mark, and it has no status whose name starts with "Marking as read"
- **AND** after the release the row still shows as read and main's state has the thread as read
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "a thread marked as read shows as read at once"`

## MODIFIED Requirements

### Requirement: Project actions give feedback on the folder row

Project rename ("Renaming..."), hide icon ("Hiding icon...") and detect icon again ("Detecting icon...") SHALL use the shared action lifecycle and show their pending indicator and inline error on the project's folder row. Remove project and remove worktree SHALL use it too, but SHALL show no pending indicator: their folder row leaves the list at once. When one fails, the row SHALL be listed again with the error under it.

#### Scenario: Project actions show progress on the folder row

- **WHEN** for a git project with a detected icon and one more project in the app, main's handler is held and the item chosen from the folder row's menu, in this order: "Hide icon" and "Detect icon again" on the project's row; then a thread is started in the Worktree environment of the project (not held); then "Remove" on the project's row (confirming the dialog), then "Remove worktree" on the worktree's own folder row (confirming the dialog)
- **THEN** while the icon handlers are held the row shows a status whose name starts with "Hiding icon" and "Detecting icon", and after each release the status is gone and the icon is hidden, then shown again
- **AND** within 150 ms of confirming "Remove", while its handler is held, the project's row is gone, the worktree's own folder row is shown, and the sidebar has no status whose name starts with "Removing"
- **AND** within 150 ms of confirming "Remove worktree", while its handler is held, the worktree's row is gone and there is no such status
- **AND** after each release the sidebar's folder rows and the selected thread are the same as just before the release
- **AND** after the last release no alert is shown, the worktree's folder no longer exists on disk, and the app state has no workspace for it
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "project actions show progress on the folder row"`

### Requirement: A slow action shows a pending indicator after 150 ms

When an action starts, its control or row SHALL be marked busy at once (`aria-busy="true"`). If it is still pending 150 ms after it started, it SHALL show a pending indicator: a spinner with a status named by the action's progress text (for example "Pinning..."). The indicator and the busy mark SHALL go away when the action settles. An action that settles within 150 ms, or shows its result at once, SHALL never show the indicator.

#### Scenario: A fast action never shows its indicator

- **WHEN** an action starts and settles 100 ms later
- **THEN** its status is pending until it settles and idle afterwards
- **AND** its indicator is never shown
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-tracker.spec.ts -g "an action that settles before the delay never shows its indicator"`

#### Scenario: A slow action shows its indicator until it settles

- **WHEN** an action starts and is still pending after 150 ms, and settles 2 s after it started
- **THEN** its indicator is hidden before 150 ms, shown from 150 ms on, and hidden again once the action settles
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-tracker.spec.ts -g "an action still pending after the delay shows its indicator until it settles"`

## REMOVED Requirements

### Requirement: Scheduled task actions give feedback on the task row

**Reason**: The action shows its result at once, so its old scenario no longer holds.

**Migration**: Replaced by the requirement "Scheduled task actions show their result on the task row".

### Requirement: Forking a thread uses the action helper

**Reason**: The action shows its result at once, so its old scenario no longer holds.

**Migration**: Replaced by the requirement "The fork dialog closes once the fork is listed".

### Requirement: Thread row actions give feedback on the row

**Reason**: The action shows its result at once, so its old scenario no longer holds.

**Migration**: Replaced by the requirement "Thread row actions show progress or their result on the row".
