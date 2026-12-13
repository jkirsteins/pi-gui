# runtime-status Specification

## Purpose

Keeps the pi-gui window responsive whatever a pi extension does. When a thread's work has to wait for its runtime process, the thread shows why, so a wait is never mistaken for a freeze.

## Requirements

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

The system SHALL open the window at launch without waiting for any runtime process, and SHALL start no runtime process at launch or on a state refresh. Threads and workspaces SHALL come from main's catalog; a thread it lists as running at launch was interrupted and SHALL be shown idle. Runtime-backed content SHALL show "Starting pi..." until its process is ready. Quitting SHALL work while a runtime has not started.

#### Scenario: The window opens and quits while pi has not started

- **WHEN** the app has a saved thread A selected whose catalog entry still says running, as after a quit during A's turn, and it launches with the test start gate holding every runtime process before it is ready
- **THEN** the window is visible, the sidebar lists A as not running, A's thread view shows "Starting pi...", and Settings shows "Starting pi..."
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

### Requirement: A new thread or message taken while pi starts waits visibly and runs once

While the runtime that an action needs is starting, the surface it was taken on SHALL show "Starting pi..." instead of any other reason, and SHALL accept the action. The action SHALL run exactly once when the runtime is ready. This covers starting a thread from New thread and sending a message in a thread.

#### Scenario: New thread shows Starting pi and starts the thread once pi is ready

- **WHEN** a provider and model are configured, the app launches with the test start gate holding every runtime process, and a prompt is typed in New thread
- **THEN** New thread shows "Starting pi...", does not show the text "connect a provider", and Start thread is enabled
- **AND** after Start thread is clicked and the gate file is removed, exactly one new thread exists and its prompt gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "new thread shows Starting pi and starts the thread once pi is ready"`

### Requirement: A slash command is refused until pi is ready

While a thread's runtime is neither ready nor busy, the system SHALL refuse a slash command sent in that thread without waiting. It SHALL keep the text in the thread's composer and show a message that says to send the command again when pi is ready. The refusal SHALL NOT hold any other window action.

#### Scenario: A slash command sent while pi starts is kept until pi is ready

- **WHEN** a saved thread A's project extension registers a slash command that records each run, the app launches with the test start gate holding every runtime process, and the command is typed in A's composer and sent with Enter
- **THEN** while the gate file exists, A's thread view shows "Starting pi...", A's composer still holds the command text, a message says to send the command again when pi is ready, the Settings shortcut shows the Settings surface within 5 seconds, and the command has not run
- **AND** after the gate file is removed and "Starting pi..." is gone, sending the command again with Enter makes it run exactly once, in A's runtime process
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a slash command sent while pi starts is kept until pi is ready"`

### Requirement: Selecting a thread while pi starts holds no other window action

When the user selects a thread whose runtime is not ready, main SHALL select the thread and answer at once. Main SHALL load the thread's history outside the window's action queue and push it to the window once the runtime is ready. A history load that ends after a newer selection SHALL NOT change the window's thread and SHALL NOT show its messages.

#### Scenario: A thread selected while pi starts leaves the window free and shows its history once pi is ready

- **WHEN** a saved thread B has one exchange, the app launches with the test start gate holding every runtime process, and B is selected in the sidebar
- **THEN** while the gate file exists, B's thread view shows "Starting pi..." and "Loading history...", and after the Settings shortcut main's state for the window shows the Settings view within 5 seconds
- **AND** after Escape and the removal of the gate file, B's reply shows in the thread view without selecting B again, and main's thread is B
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "selecting a thread while pi starts leaves the window free and loads its history"`

#### Scenario: A late history load does not replace a newer selection

- **WHEN** saved threads B and C each have one exchange, the app launches with the start gate set but its file absent, B is selected and shows its reply, the gate file is created, C is selected and shows "Starting pi...", and B is selected again
- **THEN** main's thread is B within 5 seconds, and B's reply shows
- **AND** after the gate file is removed and C's runtime has loaded C's commands, the header title is "Select B", main's thread is B, C's reply is not in the thread view, and every header title and transcript recorded from the removal until then is B's
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a late history load does not replace a newer selection"`
