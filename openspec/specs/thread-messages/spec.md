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
- **THEN** the tool result is an error whose text names the authentication or API key failure, and its text does not start with "Sent message"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:thread-message-delivery --grep "reports a recipient that cannot start its turn"`

### Requirement: Sending to a running thread queues the message and returns at once

When `send_message_to_thread` targets a thread that is already running, the tool SHALL queue the message as a follow-up, return without waiting for the running turn, and report the message as queued.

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
