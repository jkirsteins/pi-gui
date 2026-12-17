## MODIFIED Requirements

### Requirement: The window never waits for pi

The system SHALL open the window at launch without waiting for any runtime process. At launch it SHALL start processes only for threads that continue or show a card again, and none on a state refresh. Threads and workspaces SHALL come from main's catalog; a thread it lists as running at launch SHALL be shown idle until its continued run starts. Runtime-backed content SHALL show "Starting pi..." until its process is ready. Quitting SHALL work while a runtime has not started.

#### Scenario: The window opens and quits while pi has not started

- **WHEN** the app has a saved thread A selected whose catalog entry still says running, as after a quit during A's turn, and it launches with the test start gate holding every runtime process before it is ready
- **THEN** the window is visible, the sidebar lists A as not running, A's thread view shows "Starting pi...", and Settings shows "Starting pi..."
- **AND** quitting the app while the gate is still held makes the app exit, and none of the runtime pids the app reported is alive afterwards
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "the window opens and quit works while pi has not started"`
