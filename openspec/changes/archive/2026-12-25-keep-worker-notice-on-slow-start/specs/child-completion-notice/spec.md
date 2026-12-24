## ADDED Requirements

### Requirement: A slow worker start is reported as delivered and keeps the notice

When a parent sends work to an idle child (`send_message_to_thread`, or the `create_child_thread` brief) and the app stops waiting for the child's start while the delivery is still in progress, the app SHALL NOT report the send as failed. The result SHALL say the message was delivered, the worker is slow to start, the message must not be sent again, and a notice will follow. The app SHALL deliver the message once, and the parent SHALL get exactly one notice when the run ends.

#### Scenario: A slow start is reported as delivered and the parent is woken when the run ends

- **WHEN** a parent calls `send_message_to_thread` to its idle child, the child's start is held until after the app stops waiting for it, and then the child runs and ends with the reply "Done 7Q"
- **THEN** the tool result has no error, has status `starting`, and its text says the message was delivered, must not be sent again, and a notice will follow
- **AND** the child received the message once
- **AND** the parent gets exactly one notice, with `Status: completed` and "Done 7Q"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/slow-worker-start.spec.ts -g "a slow start is reported as delivered and the parent is woken when the run ends"`

#### Scenario: A slow first start of a new worker is not an error

- **WHEN** a parent calls `create_child_thread`, the child's first start is held until after the app stops waiting for it, and then the child runs and ends with the reply "Brief done 4K"
- **THEN** the tool result has no error and reports the initial prompt as `starting`
- **AND** the parent gets no notice before the child's run ends
- **AND** the parent then gets exactly one notice, with `Status: completed` and "Brief done 4K"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/slow-worker-start.spec.ts -g "a slow first start of a new worker is not an error"`

### Requirement: A failed delivery leaves no notice owed

A delivery to a child that fails before the app stops waiting for the start SHALL be reported as an error and SHALL leave no notice owed. A delivery that fails after the app stopped waiting SHALL end with exactly one notice to the parent with `Status: failed`.

#### Scenario: A delivery that fails after a slow start ends with a failed notice

- **WHEN** a parent calls `send_message_to_thread` to its idle child, the child's start is held until after the app stops waiting for it, and then the delivery fails with "session load failed"
- **THEN** the tool result has no error and has status `starting`
- **AND** the parent gets exactly one notice, with `Status: failed`
- **AND** the child thread shows the error "session load failed"
- **AND** no notice is still owed for the child
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/slow-worker-start.spec.ts -g "a delivery that fails after a slow start ends with a failed notice"`

#### Scenario: A send that fails before the app stops waiting is still an error

- **WHEN** a parent calls `send_message_to_thread` to its idle child and the delivery fails with "session load failed" before the app stops waiting for the start
- **THEN** the tool result is an error that contains "session load failed"
- **AND** no notice is owed for the child, and the parent gets no notice
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/slow-worker-start.spec.ts -g "a send that fails before the app stops waiting is still an error"`

## MODIFIED Requirements

### Requirement: A child that reports itself gets no extra notice

If the child sends a message to its parent with `send_message_to_thread` after the parent's request, and that message is delivered when the call returns (status `sent` or `queued`), the app SHALL NOT add a notice when that run ends. A report that is still on its way when the call returns (status `waiting` or `starting`) SHALL NOT cancel the notice: the parent SHALL still get one notice when the run ends, even if the report also arrives.

#### Scenario: A worker that reports gets no extra notice

- **WHEN** a parent calls `create_child_thread`, and the child's run calls `send_message_to_thread` to the parent with "Report 5M" and then ends with a plain reply
- **THEN** 5 seconds after the child's run ends the parent's transcript holds the message "Report 5M" and no notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a worker that reports gets no extra notice"`

#### Scenario: A report still on its way does not cancel the notice

- **WHEN** a parent sends work to its idle child, the child's run calls `send_message_to_thread` to the idle parent, the parent's start is held until after the app stops waiting for it, and then the report is delivered and the child's run ends
- **THEN** the report's tool result has status `starting`
- **AND** the parent gets exactly one notice, with `Status: completed`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/slow-worker-start.spec.ts -g "a report still on its way does not cancel the worker's notice"`
