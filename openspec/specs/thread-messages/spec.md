# thread-messages Specification

## Purpose

Defines how an agent in one thread delivers a message to another thread with `send_message_to_thread`, and when the tool call returns, so a sender is never held busy by the recipient's work.

## Requirements

### Requirement: Sending to an idle thread returns once its turn has started

When `send_message_to_thread` targets a thread that is not running, the tool SHALL return as soon as the recipient has accepted the message and started a turn for it. It SHALL NOT wait for that turn to end. The result SHALL report the message as sent. This SHALL hold for a recipient in the same project and for one in another project.

#### Scenario: Idle recipient in the same project

- **WHEN** `send_message_to_thread` targets an idle thread in the same project, and that thread's model never answers
- **THEN** the tool returns with status "sent" while the recipient's model request is still pending, and the recipient's session status is "running"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:thread-message-delivery --grep "returns while an idle same-project recipient's turn is in flight"`

#### Scenario: Idle recipient in another project

- **WHEN** `send_message_to_thread` targets an idle thread in another project, and that thread's model never answers
- **THEN** the tool returns with status "sent" while the recipient's model request is still pending, and the recipient's session status is "running"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:thread-message-delivery --grep "returns while an idle other-project recipient's turn is in flight"`

### Requirement: A recipient that cannot start its turn is reported as a failure

When `send_message_to_thread` targets an idle thread whose turn fails to start, the tool SHALL return an error result that names the failure, and SHALL NOT report the message as sent.

#### Scenario: Recipient without provider credentials

- **WHEN** `send_message_to_thread` targets an idle thread whose model has no credentials
- **THEN** the tool result has an error, and both the error and the result text name the failure with "API key", "authentication", "credential" or "Unknown provider" (in any case), the text does not start with "Sent message", and the result has no delivery status
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:thread-message-delivery --grep "reports a recipient that cannot start its turn"`

### Requirement: Sending to a running thread queues the message and returns at once

When `send_message_to_thread` targets a thread that is already running, the tool SHALL hand the message to the thread as a steer, so pi delivers it after the thread's current tool calls finish and before its next model call. The tool SHALL return without waiting for the running turn, and report the message as queued.

#### Scenario: Running recipient

- **WHEN** `send_message_to_thread` targets a thread whose current turn is waiting on a model that never answers
- **THEN** the tool returns with status "queued" and a pending message count of at least 1, while the recipient's model request is still pending
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:thread-message-delivery --grep "queues for a running recipient and returns at once"`

### Requirement: The sender's turn ends while the recipient keeps working

A sender whose agent messages an idle thread and then finishes its reply SHALL become idle, and its sidebar row SHALL stop showing the running mark, even while the recipient's turn is still running.

#### Scenario: Real agent loop with a recipient that keeps running

- **WHEN** in the desktop app a sender thread's agent lists threads, calls `send_message_to_thread` on an idle sibling whose model never answers, and then replies with text
- **THEN** the sender's session status becomes "idle" and its sidebar row has no `.session-row__status--running` element, while the sibling's session status is "running" and its model request is still pending
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:thread-message-delivery --grep "sender row stops running while the recipient still runs"`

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

### Requirement: A thread message a stopped run did not take waits for the next run

When the user stops a running thread, a thread message that the run had not taken yet SHALL NOT be dropped and SHALL NOT start a run. It SHALL reach the model with the thread's next run, after that run's first message. The transcript SHALL show it from then on.

Why: a thread message never shows outside the transcript, so a dropped one would vanish without the user ever seeing it.

#### Scenario: A thread message a stopped run did not take reaches the next run

- **WHEN** a thread runs a turn on the user message "first" whose model reply the test holds, the queue is set to a steer thread message S, and the run is stopped
- **THEN** 300 ms after the stop no new model request was made, the session is idle, its queue is empty, and the transcript holds no item with S's content
- **AND** when the user message "next" is then sent, the model's first request of that run ends with "next" and then S's content, each as a user message, S's content appears in it once, and the transcript holds S as a `custom` item of type `pi-gui.thread-message` with the details it was sent with
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a thread message a stopped run did not take reaches the next run" packages/pi-sdk-driver/test/thread-messages.test.mts`
