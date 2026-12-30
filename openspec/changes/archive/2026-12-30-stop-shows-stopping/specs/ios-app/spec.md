## ADDED Requirements

### Requirement: The composer shows that the thread is stopping

While the composer view is `stopping`, the app SHALL show the text "Stopping..." with the running mark, and, when the message box is empty, a disabled Stop button. With text in the box the app SHALL show the usual send actions.

#### Scenario: The phone shows Stopping while the desktop holds the stop

- **WHEN** a simulator is paired with a real desktop, Alpha is open on the phone and runs, the desktop holds the phone's commands, and the user taps `stop`
- **THEN** within 2 seconds the mark `composer-running` has the label "Stopping...", and `stop` is there and disabled
- **AND** after a second tap on `stop` the desktop holds one command
- **WHEN** the desktop releases the commands
- **THEN** `composer-running` is gone, `send` shows instead of `stop`, and Alpha does not run on the desktop
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows Stopping while the desktop holds the stop"`
