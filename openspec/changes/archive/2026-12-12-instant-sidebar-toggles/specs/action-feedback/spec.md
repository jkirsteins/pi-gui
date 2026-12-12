## MODIFIED Requirements

### Requirement: Sidebar controls give feedback on the control

The thread grouping control ("Changing grouping..."), the "Open folder" button in the Threads section header and the "Open first folder" button of the empty folder list (both "Opening folder...", one shared pending action) SHALL use the shared action lifecycle, be disabled and show their pending indicator while pending, and show their inline error under the Threads section header. The grouping control SHALL be an optimistic action: it SHALL show the new grouping at once.

#### Scenario: Grouping and open folder show progress on their controls and run once

- **WHEN** main's grouping handler is held and the user picks the other grouping, and then main's pick-folder handler is held (with the next folder dialog stubbed to a new folder) and the user clicks the "Open folder" button twice
- **THEN** while held the threads are shown in the new grouping: the time sections are shown when the new grouping is Time, and no time section is shown when it is Workspace
- **AND** while held the grouping control is disabled and shows a status whose name starts with "Changing grouping"
- **AND** while held the "Open folder" button is disabled and shows a status whose name starts with "Opening folder", and main's pick-folder handler has been called exactly once
- **AND** after the releases the new grouping is shown and the new folder is listed
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "grouping and open folder show progress on their controls and run once"`

#### Scenario: A failed grouping change goes back and shows the error

- **WHEN** a project with one thread is shown in Time grouping, main's grouping handler is held and set to fail with "forced grouping failure", the user picks Workspace grouping, and the handler is released
- **THEN** no time section was shown while the handler was held
- **AND** after release the time sections are shown again and an alert containing "forced grouping failure" is shown directly under the Threads section header
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "a failed grouping change goes back and shows the error"`

#### Scenario: Open first folder shows progress and runs once

- **WHEN** the app has no folders, main's pick-folder handler is held, the next folder dialog is stubbed to a new folder, and the user clicks the empty list's "Open first folder" button twice
- **THEN** while held the "Open first folder" button is disabled and shows a status whose name starts with "Opening folder"
- **AND** main's pick-folder handler has been called exactly once
- **AND** after release the new folder is listed and the empty folder list is gone
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "open first folder shows progress and runs once"`
