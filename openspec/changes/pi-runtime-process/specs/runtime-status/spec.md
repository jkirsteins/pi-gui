# Spec Delta

## Purpose

Keeps the pi-gui window responsive whatever a pi extension does. When a thread's work has to wait for its runtime process, the thread shows why, so a wait is never mistaken for a freeze.

## ADDED Requirements

### Requirement: The window keeps reacting while a family waits

The system SHALL keep the window reacting to input, and threads of other families running, while a runtime process cannot answer. One cause is an extension that blocks the process's event loop. Waiting is allowed only for the threads of the family whose process cannot answer.

#### Scenario: Input works while an extension blocks its family

- **WHEN** a tool of thread A's project extension busy-loops its runtime process until the test removes a gate file
- **THEN** clicking thread B of another family in the sidebar selects it, and text typed in B's composer appears there, while A's tool still runs
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "the window keeps reacting while an extension blocks its family's process"`

#### Scenario: Other families keep streaming

- **WHEN** thread A's runtime process is blocked the same way and a message is sent in thread B of another family
- **THEN** B's reply streams in and B's turn completes while A's tool still runs
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "another family's thread streams a reply while one family is blocked"`

### Requirement: The window never waits for pi

The system SHALL open the window at launch without waiting for any runtime process. Threads and workspaces SHALL come from main's own catalog. Content that needs a runtime process SHALL show "Starting pi..." until that process is ready: a thread's view for its family's process, and Settings for the workspace runtime. Quitting SHALL work while a runtime process has not started.

#### Scenario: The window opens and quits while pi has not started

- **WHEN** the app has a saved thread A selected, and it launches with the test start gate holding every runtime process before it is ready
- **THEN** the window is visible, the sidebar lists A, A's thread view shows "Starting pi...", and Settings shows "Starting pi..."
- **AND** quitting the app while the gate is still held makes the app exit, and none of the runtime pids the app reported is alive afterwards
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "the window opens and quit works while pi has not started"`

### Requirement: A busy family shows "pi is busy"

The system SHALL show "pi is busy", with a "Restart pi" button, in the thread view of every thread of a family whose runtime process has stopped answering main's heartbeat. It SHALL remove the text once the process answers again. Threads of other families SHALL NOT show it. Checks of this behaviour SHALL NOT depend on how long the heartbeat waits.

#### Scenario: The busy text shows until the extension lets go

- **WHEN** thread A's runtime process is blocked until the test removes a gate file
- **THEN** A's thread view shows "pi is busy" with a "Restart pi" button, and thread B of another family shows neither
- **AND** after the gate file is removed the text and the button disappear and A's turn completes with the tool's result
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a blocked family's thread shows pi is busy until the extension lets go"`

#### Scenario: Busy covers the whole family and nothing else

- **WHEN** on a test clock a family's process leaves a heartbeat unanswered past the busy threshold, and later answers it
- **THEN** every thread of that family is marked busy and no thread of another family is, and the mark is gone after the answer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a missed heartbeat marks every thread of the family busy until the process answers"`

### Requirement: Starting a family's process shows "Starting pi..."

The system SHALL show "Starting pi..." in the thread view of every thread of a family whose runtime process has been started and is not yet ready. It SHALL remove the text once the process is ready.

#### Scenario: Opening a thread whose runtime is starting

- **WHEN** runtime processes are held before they report ready by a test gate file, and a thread is opened
- **THEN** the thread view shows "Starting pi..."
- **AND** after the gate file is removed the text disappears and a message sent in the thread gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "opening a thread shows Starting pi until its runtime is ready"`

#### Scenario: Starting covers the whole family and nothing else

- **WHEN** a family's process has been started and has not reported ready, and later reports ready
- **THEN** every thread of that family is marked starting and no thread of another family is, and the mark is gone once the process is ready
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a starting process marks every thread of its family starting until it is ready"`
