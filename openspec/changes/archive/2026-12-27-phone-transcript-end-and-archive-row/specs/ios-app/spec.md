## ADDED Requirements

### Requirement: The thread list's Archive swipe takes the row away once

A thread row SHALL offer an "Archive" swipe action with the identifier `archive-<thread id>` when its `can_archive` is true. The action SHALL be destructive only when the row's `archive_asks` is false, because the list slides a row away at once for a destructive action, and the core has taken that row out of the view in the same step. When `archive_asks` is true the action SHALL not be destructive, so the row stays while the question is open. The list SHALL animate every change of its thread rows, so a row that leaves or comes back does not draw on top of another row.

#### Scenario: On the simulator, an archived row leaves the list before the desktop answers

- **WHEN** a pi-gui desktop in e2e test mode has the threads "Alpha" and "Beta" with no stage, the app pairs with it, and the desktop then holds every phone command
- **AND** the test swipes the row "Beta" to the left and taps the action `archive-<Beta's id>`
- **THEN** a button "Archive" of the question shows, and the row "Beta" is still listed
- **AND WHEN** the test taps "Archive"
- **THEN** within 2 seconds the row "Beta" is not listed, while the desktop holds the archive command
- **AND WHEN** the desktop lets the command go 5 seconds after it got it
- **THEN** 12 seconds after the tap the row "Beta" is not listed and the row "Alpha" is listed, and the desktop has archived "Beta"
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app takes an archived row out of the list before the desktop answers"`
