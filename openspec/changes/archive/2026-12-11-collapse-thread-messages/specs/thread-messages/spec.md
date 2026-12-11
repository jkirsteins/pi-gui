## ADDED Requirements

### Requirement: A thread message is recorded as the app's own message with its sender

A message that `send_message_to_thread` delivers, and a run-ended notice, SHALL reach the receiver as a pi custom message of type `pi-gui.thread-message`, not a user message. Its details SHALL record the sender's ids, project, title, kind and, for a notice, the run status. The model SHALL read its content, the origin header and the body, as a user turn. Type and details SHALL survive reopening the session.

Why: a person or a model can write any text, but only the app writes these details.

#### Scenario: A thread message to an idle thread starts a turn and keeps its sender after reopening

- **WHEN** the driver gets a thread message for an idle thread, then gets a queued thread message after pi has settled but before the app has heard that the run ended, and the session is then closed and opened in a new driver
- **THEN** each thread message starts a run whose model request ends with the message's content as a user message, the queued one causes exactly one `queuedMessageStarted` event, and the transcript holds both as `custom` items with type `pi-gui.thread-message` and the details they were sent with, and no user message with their text
- **AND** after reopening, both items still carry those details
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a thread message to an idle thread starts a turn and keeps its sender after reopening" packages/pi-sdk-driver/test/thread-messages.test.mts`

#### Scenario: A running thread takes thread messages as steer and follow-up, each once

- **WHEN** a thread runs a turn on the user message "first", and the queue is set to a follow-up thread message F and a steer thread message S, and then set again to F, S and a user follow-up "after", before the turn ends
- **THEN** the thread finishes in one run, the model's last request holds "first", S, F and "after" in that order with S and F once each, one `queuedMessageStarted` event was sent for each of the three, and the queue is empty at the end
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a running thread takes thread messages as steer and follow-up, each once" packages/pi-sdk-driver/test/thread-messages.test.mts`

### Requirement: A thread message counts as input when the run status is read

When the app reads how a thread's newest run ended, a thread message newer than the newest assistant reply SHALL count as unanswered input, as a user message does. Other custom messages SHALL NOT.

Why: the run-ended notice and the thread's status take this reading, and a reply that came before a worker's message did not answer it.

#### Scenario: A thread message after a finished reply leaves the run incomplete

- **WHEN** the unit test reads the run outcome of a completed assistant reply followed by a `pi-gui.thread-message` custom message, and of a completed reply followed by a custom message of another type
- **THEN** the first is `incomplete` and the second is `completed`
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "lastRunOutcome reports how the newest assistant reply ended" packages/pi-sdk-driver/test/session-supervisor-utils.test.mts`

## MODIFIED Requirements

### Requirement: A recipient that cannot start its turn is reported as a failure

When `send_message_to_thread` targets an idle thread whose turn fails to start, the tool SHALL return an error result that names the failure, and SHALL NOT report the message as sent.

#### Scenario: Recipient without provider credentials

- **WHEN** `send_message_to_thread` targets an idle thread whose model has no credentials
- **THEN** the tool result has an error, and both the error and the result text name the failure with "API key", "authentication", "credential" or "Unknown provider" (in any case), the text does not start with "Sent message", and the result has no delivery status
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:thread-message-delivery --grep "reports a recipient that cannot start its turn"`
