## REMOVED Requirements

### Requirement: An action taken while pi starts waits visibly and runs once

**Reason**: A slash command no longer waits for pi and runs by itself. It is refused until pi is ready. The rest of the requirement moves to "A new thread or message taken while pi starts waits visibly and runs once".

**Migration**: The New thread scenario moves unchanged to "A new thread or message taken while pi starts waits visibly and runs once". The slash command scenario is replaced by "A slash command sent while pi starts is kept until pi is ready".

## ADDED Requirements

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
