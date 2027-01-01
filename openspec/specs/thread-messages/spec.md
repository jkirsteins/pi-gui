# thread-messages Specification

## Purpose

Defines how an agent in one thread delivers a message to another thread with `send_message_to_thread`, and when the tool call returns, so a sender is never held busy by the recipient's work. A **thread message** is a message that this tool or a run-ended notice delivers.

## Requirements

### Requirement: Sending to an idle thread returns once its turn has started

When `send_message_to_thread` targets a thread that is not running, in the same project or another, the tool SHALL return as soon as the recipient has accepted the message and started a turn for it, and SHALL report it as `sent`. It SHALL NOT wait for that turn to end.

#### Scenario: The recipient keeps working

- **WHEN** the recipient is idle and its turn takes a long time
- **THEN** the tool returns `sent` while the recipient is running

### Requirement: A recipient that cannot start its turn is reported as a failure

When the recipient's turn fails to start, the tool SHALL return an error that names the failure, and SHALL NOT report the message as sent or give a delivery status.

#### Scenario: Recipient without provider credentials

- **WHEN** the recipient's model has no credentials
- **THEN** the result is an error that names the failure

### Requirement: Sending to a running thread queues the message and returns at once

A message to a running thread SHALL be handed over as a steer, so pi delivers it after the thread's current tool calls finish and before its next model call. The tool SHALL return without waiting for the running turn, and report the message as `queued` with the count of pending messages.

#### Scenario: Running recipient

- **WHEN** the recipient is in the middle of a turn
- **THEN** the tool returns `queued` while that turn is still running

#### Scenario: The recipient is in a long tool call

- **WHEN** the recipient would make more model calls after its current tool call
- **THEN** its next model call already holds the message, before its run ends

### Requirement: The sender's turn ends while the recipient keeps working

A sender whose agent messages an idle thread and then finishes its reply SHALL become idle, and its sidebar row SHALL stop showing the running mark, even while the recipient's turn is still running.

#### Scenario: The sender replies after sending

- **WHEN** the sender's agent sends to an idle thread and then ends its reply
- **THEN** the sender is idle without a running mark, and the recipient is still running

### Requirement: A thread message is recorded as the app's own message with its sender

A thread message SHALL reach the receiver as a pi custom message of type `pi-gui.thread-message`, never as a user message. Only the app writes its details: the sender's ids, project, title, kind and, for a notice, the run status. The model SHALL read its content, the origin header and the body, as a user turn.

#### Scenario: A message to an idle thread

- **WHEN** a thread message reaches an idle thread
- **THEN** it starts a run, and the transcript holds it as a `custom` item with those details and no user message with its text

### Requirement: A thread message keeps its sender after reopening

The type and details of a thread message SHALL survive reopening the session.

#### Scenario: The session is reopened

- **WHEN** a session that holds thread messages is closed and opened again
- **THEN** each message still has its type and details

### Requirement: Each queued thread message is taken once

Thread messages queued as steer or follow-up on a running thread SHALL each reach the model once, in one run, steers before follow-ups and follow-ups in queue order, also when the queue is set again before the turn ends. Each queued message, a user follow-up included, SHALL cause one `queuedMessageStarted` event, and the queue SHALL end empty.

#### Scenario: A steer and follow-ups are queued

- **WHEN** a running thread has a follow-up thread message, a steer thread message and then a user follow-up queued
- **THEN** the model gets the steer, then the thread follow-up, then the user follow-up, each once

#### Scenario: A message is queued as a run ends

- **WHEN** a thread message is queued after pi has settled but before the app has heard that the run ended
- **THEN** it starts a run, with one `queuedMessageStarted` event

### Requirement: A thread message counts as input when the run status is read

When the app reads how a thread's newest run ended, a thread message newer than the newest assistant reply SHALL count as unanswered input, as a user message does. Other custom messages SHALL NOT.

#### Scenario: A thread message follows a finished reply

- **WHEN** a thread message comes after the newest completed reply
- **THEN** the run reads as `incomplete`

#### Scenario: Another custom message follows a finished reply

- **WHEN** a custom message of another type comes after the newest completed reply
- **THEN** the run reads as `completed`

### Requirement: A thread message a stopped run did not take waits for the next run

When the user stops a running thread, a thread message that the run had not taken yet SHALL NOT be dropped and SHALL NOT start a run. It SHALL reach the model with the thread's next run, after that run's first message, and the transcript SHALL show it from then on.

#### Scenario: The run is stopped with a steer waiting

- **WHEN** the user stops a run that has a thread message waiting
- **THEN** the thread is idle with an empty queue, and the transcript does not show the message yet

#### Scenario: The next run starts

- **WHEN** the user then sends a message
- **THEN** the model gets that message and then the thread message, once
