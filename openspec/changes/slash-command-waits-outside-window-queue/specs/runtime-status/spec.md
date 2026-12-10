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
- **AND** after the gate file is removed the command has run exactly once
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "window actions work while a slash command waits for pi to start"`
