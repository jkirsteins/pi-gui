## ADDED Requirements

### Requirement: A failed action shows its error under its row or control

When an action fails, the app SHALL show the error message as an alert directly under the row or control the action belongs to, with a Dismiss button and without Electron's "Error invoking remote method" prefix. The alert SHALL stay until the user dismisses it or starts the same action again.

#### Scenario: A failed action keeps its error until dismissed or run again

- **WHEN** an action fails with the message "disk full", then that error is dismissed, then the action fails again and is started once more
- **THEN** its status is failed with "disk full" until dismissed, idle after dismissing, failed after the second failure, and pending with no error after the new start
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-tracker.spec.ts -g "a failed action keeps its error until dismissed or run again"`

#### Scenario: A rejected request shows only its message

- **WHEN** the request rejects with "Error invoking remote method 'pi-gui:archive-session': Error: disk full"
- **THEN** the action's error is "disk full"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-tracker.spec.ts -g "a rejected request shows only its message"`

#### Scenario: A forced archive failure shows the error under the thread row

- **WHEN** main's archive handler is held and set to fail with "forced archive failure", the user archives a thread from its row, and the handler is released
- **THEN** an alert containing "forced archive failure" is shown directly under that thread's row
- **AND** the alert does not contain "Error invoking remote method"
- **AND** the thread is still listed outside Archived
- **AND** clicking the alert's Dismiss button removes the alert
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "a forced archive failure shows the error under the thread row"`

## MODIFIED Requirements

### Requirement: Project actions give feedback on the folder row

Project rename ("Renaming..."), remove ("Removing..."), hide icon ("Hiding icon..."), and detect icon again ("Detecting icon...") SHALL use the shared action lifecycle and show their pending indicator and inline error on the project's folder row; remove worktree ("Removing worktree...") SHALL show them on the worktree's own folder row, which exists once the worktree's project has been removed from the app.

#### Scenario: Project actions show progress on the folder row

- **WHEN** for a git project with a detected icon, main's handler is held and the item chosen from the folder row's menu, in this order: "Hide icon" and "Detect icon again" on the project's row; then a thread is started in the Worktree environment of the project (not held); then "Remove" on the project's row (confirming the dialog), then "Remove worktree" on the worktree's own folder row that appears once the project is gone (confirming the dialog)
- **THEN** while each handler is held the affected folder row shows a status whose name starts with "Hiding icon", "Detecting icon", "Removing" or "Removing worktree" respectively
- **AND** after each release the status is gone and the change is shown: the icon is hidden, the icon is shown again, the project's row is gone and the worktree's own row is shown
- **AND** after the "Remove worktree" release no alert is shown, the worktree's folder no longer exists on disk, and neither the worktree's row nor its workspace is in the app
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "project actions show progress on the folder row"`

## REMOVED Requirements

### Requirement: A failed action shows its error inline

**Reason**: Its scenario "A failure main reports shows under the folder row" used "Create permanent worktree", which this change removes. The requirement text and its other three scenarios move unchanged to "A failed action shows its error under its row or control". An error under a folder row stays covered by "A renamed project shows its new name at once and a failure restores it".

**Migration**: None. Delete the test "a failure main reports shows under the folder row" from `apps/desktop/tests/core/responsive-actions.spec.ts`.
