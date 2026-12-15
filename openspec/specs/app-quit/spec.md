# app-quit Specification

## Purpose

How fast the desktop app's process exits after a quit request, and which Chromium shutdown work pi-gui keeps out of that time.

## Requirements

### Requirement: Quit exits within 5 s while a provider connection is open

When one pi-gui instance runs on its own, its process SHALL exit within 5 s of a quit request while no thread runs, and within 5 s of the answer "Quit now" to the quit prompt for running threads. This SHALL hold when a thread has talked to a model provider and the provider still holds the app's keep-alive HTTP connection open. pi-gui SHALL still flush its state before it exits. Quit now SHALL pause nothing new.

#### Scenario: Closing the app before its provider server

- **GIVEN** a thread got its reply from a scripted provider server, and that server reports at least one open connection from the app
- **WHEN** the test closes the app while the server is still running
- **THEN** the app has emitted `will-quit` and its process has exited with code 0 and no signal, within 5 s of the quit request
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/app-quit.spec.ts -g "quitting with an open provider connection exits within 5 s" --repeat-each 8`

#### Scenario: Quit now in the quit prompt exits within 5 s and pauses nothing

- **GIVEN** thread A's model reply is held by a scripted provider server
- **WHEN** the app is asked to quit and the test's quit prompt answers "Quit now"
- **THEN** the app has emitted `will-quit` and its process has exited with code 0 and no signal, within 5 s of the answer
- **AND** after the app starts again with the same data, A shows no "Paused" state and the sidebar shows no "paused threads"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/app-quit.spec.ts -g "quit now in the quit prompt exits within 5 s and pauses nothing"`

### Requirement: Chromium keeps no bounce-tracking database

The app SHALL run Chromium with its bounce-tracking feature (`DIPS`) switched off. Chromium then SHALL create no `DIPS` database in the user data folder, so quitting never waits for that database to be written.

#### Scenario: A fresh profile has no DIPS database after quit

- **GIVEN** the app starts with an empty user data folder and shows its window
- **WHEN** the app quits, emits `will-quit`, and its process exits with code 0 and no signal
- **THEN** the user data folder has no entry whose name starts with `DIPS`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/app-quit.spec.ts -g "quitting leaves no DIPS bounce-tracking database"`
