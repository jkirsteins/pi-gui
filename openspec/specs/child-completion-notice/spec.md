# child-completion-notice Specification

## Purpose

Makes sure a parent thread always learns when a run it started in one of its child threads has ended, even when the child does not report back itself, so delegated work never stops without the parent knowing.

## Requirements

### Requirement: A parent is told when a run it started ends unreported

When a child's run ends that its parent started (the `create_child_thread` brief or a parent's `send_message_to_thread`), and the child sent its parent no `send_message_to_thread` since that request, the app SHALL deliver one notice to the parent. It SHALL name the child's title, the child thread id that `list_threads` shows, the run's status and the child's final reply. A run that a pause ended SHALL count as ended only when its continued run ends.

#### Scenario: An idle parent is told and starts a run

- **WHEN** a parent thread calls `create_child_thread`, the parent's turn ends, and the child's run ends with the plain reply "Child final reply 7Q" without calling `send_message_to_thread`
- **THEN** within 10 seconds the parent's transcript holds exactly one notice, a thread message from the worker that contains the child's title, its child thread id, `Status: completed` and "Child final reply 7Q"
- **AND** the parent starts a run on it with no user input: the model server receives a request for the parent session whose last user message is that notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "an idle parent is told when its worker finishes without reporting"`

#### Scenario: A follow-up run the parent started gets its own notice

- **WHEN** after the first notice the parent calls `send_message_to_thread` to the same, now idle, child, and the child's next run ends with the plain reply "Second reply 3K" without reporting
- **THEN** the parent's transcript holds exactly two notices, and the second contains "Second reply 3K"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a follow-up run the parent started gets its own notice"`

#### Scenario: A follow-up sent in answer to the worker's report gets a notice

- **WHEN** a child's run calls `send_message_to_thread` to its idle parent with "Report R1", the parent's run started by that report calls `send_message_to_thread` to the child with "Fix F2 please", and the child's next run ends with the plain reply "Fixed F2 reply" without reporting
- **THEN** the parent's transcript holds exactly one notice, and it contains "Fixed F2 reply"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a follow-up sent in answer to the worker's report gets a notice"`

### Requirement: Runs the parent did not start send no notice

A child run started by anything other than its parent SHALL NOT produce a notice. This covers a message the user types in the child thread and a scheduled task that runs in the child thread.

#### Scenario: A run the user started in the worker sends no notice

- **WHEN** a child has finished its first run and its notice has been delivered, and the user then sends a message from the child thread's composer, and that run ends without reporting
- **THEN** 5 seconds after that run ends the parent's transcript still holds exactly one notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a run the user started in the worker sends no notice"`

#### Scenario: A scheduled run in the worker sends no notice

- **WHEN** a child has finished its first run and its notice has been delivered, and a scheduled task bound to the child thread fires, and that run ends without reporting
- **THEN** 5 seconds after that run ends the parent's transcript still holds exactly one notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a scheduled run in the worker sends no notice"`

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

### Requirement: The notice says how the run ended

The notice's status SHALL be `completed` when the run ended with a normal reply, `failed` when it ended with an error, `stopped` when its run was cancelled while the notice was still owed (a Stop on its top-level thread and `stop_child_thread` forget the notice instead, so they send none), `interrupted` when the app quit before the run ended, and `incomplete` otherwise.

#### Scenario: A failed worker run is reported as failed

- **WHEN** a child's run, started by `create_child_thread`, has made one tool call, and the model server then answers the child's next request with an HTTP 400 error
- **THEN** `create_child_thread` returned without an error, and the parent receives exactly one notice and it contains `Status: failed`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a failed worker run is reported as failed"`

#### Scenario: A stopped worker run is reported as stopped

- **WHEN** a child's run, started by `create_child_thread`, is waiting on a model server that never answers, and the window calls `setChildSupervisionLoop` with the child's `childThreadId` (its `create_child_thread` result id) and the gate `stop`
- **THEN** the parent receives exactly one notice and it contains `Status: stopped`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a stopped worker run is reported as stopped"`

#### Scenario: A worker reply cut off at the token limit is reported as incomplete

- **WHEN** a child's run, started by `create_child_thread`, has made one tool call, and the model server then answers the child's next request with the text "Cut off 2W" and `finish_reason: "length"`
- **THEN** the parent receives exactly one notice and it contains `Status: incomplete`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a worker reply cut off at the token limit is reported as incomplete"`

### Requirement: The notice respects the parent's state

The app SHALL deliver the notice without changing the parent's composer draft. A parent that is idle SHALL start a run on the notice. A parent that is running SHALL get the notice as a steer: pi hands it over after the parent's current tool calls finish, before its next model call. A parent that is archived SHALL get no notice and SHALL stay archived.

#### Scenario: A busy parent gets the notice after its current turn

- **WHEN** a child's run ends without reporting while its parent's run is still waiting for a delayed model reply, and that reply then arrives
- **THEN** the parent's transcript shows the parent's delayed reply followed by exactly one notice
- **AND** the model server then receives a request for the parent session whose last user message is that notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a busy parent gets the notice after its current turn"`

#### Scenario: A busy parent gets the notice before its next model call

- **WHEN** the parent's model starts a worker with `create_child_thread` and then calls `bash` with a command that waits until a gate file exists, the worker's run ends without reporting while that command still waits, and 1 second after the worker is idle the test releases the command
- **THEN** in the parent's first model request after the `bash` tool result, whose first user message is still the parent's own request, a user message that is the notice comes after the last tool message
- **AND** the parent's transcript then holds exactly one notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a busy parent gets the notice before its next model call"`

#### Scenario: The notice leaves the parent's draft alone

- **WHEN** the parent's composer holds the unsent draft "Half typed draft 9P" and a child's run ends without reporting
- **THEN** after the notice appears in the parent's transcript, the parent's composer still holds exactly "Half typed draft 9P"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "the notice leaves the parent's draft alone"`

#### Scenario: An archived parent gets no notice

- **WHEN** a parent is archived while its child's run, started by `create_child_thread`, is still running, and that run then ends without reporting
- **THEN** 5 seconds after the run ends the parent's transcript holds no notice and the parent is still archived
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "an archived parent gets no notice"`

### Requirement: One request produces at most one notice, also across restarts

The app SHALL remember across restarts which parent requests still owe a notice. A notice already delivered SHALL NOT be delivered again after a restart. A run that was still going when the app quit SHALL be reported after the next start with status `interrupted`, unless its thread is in a paused tree or shows a card again: then it is reported when its continued run, or the run the card's answer starts, ends.

#### Scenario: A notice is not sent again after a restart

- **WHEN** a parent has received the notice for a child's run, and the app is quit and started again with the same data
- **THEN** 5 seconds after the restart the parent's transcript still holds exactly one notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a notice is not sent again after a restart"`

#### Scenario: A run cut off by quitting is reported after restart

- **WHEN** a child's run, started by `create_child_thread`, is waiting on a model server that never answers, and the app is quit and started again with the same data
- **THEN** after the restart the parent receives exactly one notice and it contains `Status: interrupted`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a worker run cut off by quitting is reported after restart"`

#### Scenario: A child that shows a card again is reported when the answer's run ends

- **WHEN** the orchestration owner runs over a fake host after a launch, where the parent P owes notices for children C and D, neither runs, D shows a card again and C does not, and the interrupted runs are reported with D left out
- **THEN** P gets exactly one notice, for C, with status `interrupted`
- **AND** after D's session is reported running and then idle with the reply "D done 4Q", and the notices have settled, P has got exactly one notice for D, with status `completed` and "D done 4Q", and two notices in all
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/restored-card-child-notice.spec.ts -g "a child that shows a card again is reported when the answer's run ends"`

### Requirement: A long final reply is shortened

When the child's final reply is longer than 4000 characters, the notice SHALL include only its first 4000 characters, followed by a line that tells the parent to use `read_thread` with the child thread id for the full reply.

#### Scenario: A long final reply is cut

- **WHEN** the notice text is built for a child whose final reply is 4000 characters, and again for one whose final reply is 4001 characters
- **THEN** the first notice holds the whole reply and no `read_thread` line
- **AND** the second holds exactly the first 4000 characters of the reply and a line naming `read_thread` and the child thread id
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/child-completion-notice.spec.ts --grep "a long final reply is cut"`

### Requirement: The notice is a thread message from the worker

The app SHALL deliver the notice as a thread message of kind run-ended, with the worker as its sender and the run's status recorded. Its content SHALL start with the origin header with the worker's project, `<workspaceId>:<sessionId>` id and title. The notice text that follows SHALL be the same as before.

Why: the parent's model and the timeline must see the notice as coming from the worker's side, not from the user, and the timeline draws it as a collapsed row.

#### Scenario: The notice starts with the worker's origin header

- **WHEN** a parent thread's model calls `create_child_thread`, the parent's turn ends, and the child's run then ends with the plain reply "Header reply 6H" without calling `send_message_to_thread`
- **THEN** the model server receives a request for the parent session whose last user message is the notice, starts with `[Message from project "<project>" in thread "<child workspaceId>:<child sessionId>" titled "<child title>"]`, a blank line and `[Worker run ended]`, and contains "Header reply 6H"
- **AND** the parent's timeline shows the notice as a row whose `thread-message-preview` reads "Run ended: completed"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "the notice starts with the worker's origin header"`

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
