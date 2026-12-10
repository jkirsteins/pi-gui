## MODIFIED Requirements

### Requirement: The window keeps reacting while a family waits

The system SHALL keep the window reacting to input, and threads of other families running, while a runtime process cannot answer. One cause is an extension that blocks the process's event loop. Another cause is a runtime process that has not started yet while a slash command sent in one of its threads waits for it. Waiting is allowed only for the threads of the family whose process cannot answer.

#### Scenario: Input works while an extension blocks its family

- **WHEN** a tool of thread A's project extension busy-loops its runtime process until the test removes a gate file
- **THEN** clicking thread B of another family in the sidebar selects it, and text typed in B's composer appears there, while A's tool still runs
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "the window keeps reacting while an extension blocks its family's process"`

#### Scenario: Other families keep streaming

- **WHEN** thread A's runtime process is blocked the same way and a message is sent in thread B of another family
- **THEN** B's reply streams in and B's turn completes while A's tool still runs
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "another family's thread streams a reply while one family is blocked"`

#### Scenario: Window actions work while a slash command waits for pi to start

- **WHEN** saved threads A and B exist, A's project extension registers a slash command that records each run, the app launches with the test start gate holding every runtime process, and the command is sent in A's composer with Enter
- **THEN** while the gate file still exists, A's thread view shows "Starting pi...", the Settings shortcut shows the Settings surface within 5 seconds, and after Settings is closed, clicking B in the sidebar makes B's title show in the thread header within 5 seconds
- **AND** the gate file still exists and the command has not run
- **AND** after the gate file is removed the command has run exactly once, in A's runtime process
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "window actions work while a slash command waits for pi to start"`

#### Scenario: A slash command sent while pi restarts after a crash does not hold the window

- **WHEN** threads A and B exist, A's thread already knows its extension slash command, A's runtime process is killed while idle, the test start gate is then held, and the command is sent in A
- **THEN** A's thread view shows "Restarting pi...", and the Settings shortcut shows the Settings surface within 5 seconds while the gate file still exists and the command has not run
- **AND** after the gate file is removed the command has run exactly once
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a slash command sent while pi restarts after a crash does not hold the window"`

### Requirement: An action taken while pi starts waits visibly and runs once

While the runtime that an action needs is starting, the surface it was taken on SHALL show "Starting pi..." instead of any other reason, and SHALL accept the action. The action SHALL run exactly once when the runtime is ready. This covers starting a thread from New thread and sending a message or slash command in a thread.

#### Scenario: New thread shows Starting pi and starts the thread once pi is ready

- **WHEN** a provider and model are configured, the app launches with the test start gate holding every runtime process, and a prompt is typed in New thread
- **THEN** New thread shows "Starting pi...", does not show the text "connect a provider", and Start thread is enabled
- **AND** after Start thread is clicked and the gate file is removed, exactly one new thread exists and its prompt gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "new thread shows Starting pi and starts the thread once pi is ready"`

#### Scenario: A slash command sent while pi starts runs once it is ready

- **WHEN** a saved thread A's project extension registers a slash command that records each run, the app launches with the test start gate holding every runtime process, and the command is typed in A's composer and sent with Enter
- **THEN** while the gate file exists A's thread view shows "Starting pi..." and the command has not run
- **AND** after the gate file is removed the command has run exactly once and A's composer is empty
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a slash command sent while pi starts runs once it is ready"`

#### Scenario: A draft typed while a slash command waits for pi is kept

- **WHEN** the app launches with the test start gate held, A's extension slash command is sent in A's composer, and then new text is typed in A's composer and saved as A's draft
- **THEN** after the gate file is removed the command has run exactly once, and after Settings is opened and closed, A's composer and A's saved draft still hold the new text
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a draft typed while a slash command waits for pi is kept"`

#### Scenario: A slash command that fails while it waits for pi goes back to its own thread

- **WHEN** the app launches with the test start gate held, A's extension slash command is sent in A's composer, thread B is selected, and A's starting runtime process is killed while the gate file still exists
- **THEN** an error banner shows and B's composer stays empty
- **AND** after A is selected again, A's composer holds the command text
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a slash command that fails while it waits for pi goes back to its own thread"`
