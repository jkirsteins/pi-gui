# test-dock-icon Specification

## Purpose

TBD - created by archiving change hide-dock-icon-in-background-tests. Update Purpose after archive.

## Requirements

### Requirement: Background test runs show no Dock icon on macOS

On macOS, a pi-gui started with `PI_APP_TEST_MODE=background` SHALL show no Dock icon, from before the app is ready onwards. A pi-gui started with `PI_APP_TEST_MODE=foreground`, or with no valid test mode, SHALL show its Dock icon as before. On Linux and Windows nothing changes, and the tests skip.

#### Scenario: A background test run hides the Dock icon

- **WHEN** pi-gui starts on macOS with `PI_APP_TEST_MODE=background`
- **THEN** `app.dock.isVisible()` was already false at the start of the app's ready handler, as recorded by the test hook `dockVisibleAtReady`
- **AND** the main process reports `app.dock.isVisible()` as false once the first window has loaded
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/app-lifecycle.spec.ts -g "hides the dock icon in background test mode"`

#### Scenario: Foreground test runs and normal runs keep the Dock icon

- **WHEN** pi-gui starts on macOS with `PI_APP_TEST_MODE` set to `foreground`, unset, or an unsupported value
- **THEN** the main process reports `app.dock.isVisible()` as true once the first window has loaded
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/app-lifecycle.spec.ts -g "keeps the dock icon when PI_APP_TEST_MODE is"`
