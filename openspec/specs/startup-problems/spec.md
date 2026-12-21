# startup-problems Specification

## Purpose

TBD - created by archiving change compact-startup-warnings. Update Purpose after archive.

## Requirements

### Requirement: Startup problems show as one sidebar entry

The app SHALL NOT show startup problems above the main pane in any view. When `startupDiagnostics` holds at least one item, the sidebar SHALL show one entry in its top navigation, next to Scheduled, Backlog and Settings. The entry SHALL show the number of items: "1 startup problem" for one, "<n> startup problems" otherwise. When `startupDiagnostics` is empty, the sidebar SHALL NOT show the entry. Problems that stop startup early SHALL show in the same entry.

#### Scenario: Many startup problems show as one entry with their count and no box

- **WHEN** the app starts with one existing folder, 40 saved folders that do not exist and an unreadable `scheduled-tasks.json`
- **THEN** the sidebar entry reads "41 startup problems"
- **AND** the window has no element with the test id `startup-diagnostics` and no `.startup-diagnostics` element, in the threads view and after the user opens the Scheduled view and it shows
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/startup-problems.spec.ts -g "many startup problems show as one sidebar entry and no box"`

#### Scenario: A problem that stops startup early shows in the entry

- **WHEN** the app starts with a `ui-state.json` that is not valid JSON
- **THEN** the sidebar entry reads "1 startup problem"
- **AND** after the user clicks the entry, the list shows the message that names the invalid ui-state file
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/startup-problems.spec.ts -g "a problem that stops startup early shows in the sidebar entry"`

#### Scenario: No startup problems means no entry

- **WHEN** the app starts with one existing folder and no damaged saved files, and `startupDiagnostics` stays empty after the folder is listed
- **THEN** the sidebar shows Scheduled and has no startup problems entry
- **AND** after the user collapses the sidebar with the sidebar toggle, the toggle has no startup problems dot
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/startup-problems.spec.ts -g "no startup problems means no sidebar entry"`

### Requirement: A collapsed sidebar marks its toggle when there are startup problems

While the sidebar is collapsed and `startupDiagnostics` holds at least one item, the sidebar toggle button SHALL show a warning dot. The toggle SHALL show no dot while the sidebar is open or when `startupDiagnostics` is empty.

#### Scenario: A collapsed sidebar marks the toggle while there are startup problems

- **WHEN** the app starts with one existing folder and 3 saved folders that do not exist, and the user collapses the sidebar with the sidebar toggle
- **THEN** the sidebar toggle shows the startup problems dot
- **AND** after the user opens the sidebar with the toggle, the toggle shows no dot and the sidebar entry reads "3 startup problems"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/startup-problems.spec.ts -g "a collapsed sidebar marks the toggle while there are startup problems"`

### Requirement: The entry opens a grouped list that scrolls inside the window

Clicking the entry SHALL open a modal dialog with every startup problem, one per line. Items that have a `workspacePath` SHALL be listed under one heading, "Saved projects not found", one full path per line. Every other item SHALL be listed by its `message`. The list SHALL scroll inside the dialog, and the dialog SHALL stay inside the window. The list SHALL be reachable with Tab, and a focused list SHALL scroll with the keyboard. The Close button and the Escape key SHALL close the dialog.

#### Scenario: The list groups missing folders, lists other problems and scrolls

- **WHEN** the app starts with one existing folder, 40 saved folders that do not exist and an unreadable `scheduled-tasks.json`, and the user clicks the startup problems entry
- **THEN** the dialog shows the heading "Saved projects not found" once, and the 40 lines under it each show one missing folder's full path
- **AND** it shows one more line that starts with "Scheduled tasks could not be loaded", outside that group and before the heading
- **AND** the list's `scrollHeight` is larger than its `clientHeight`, and the dialog's bottom edge is inside the window
- **AND** after the user presses Tab the list has focus, after End the list's `scrollTop` is above 0, and after Shift+Tab the Close button has focus
- **AND** after the user presses Escape, the dialog is gone; after the user opens it again and clicks Close, it is gone
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/startup-problems.spec.ts -g "the startup problems list groups missing folders and scrolls inside the window"`
