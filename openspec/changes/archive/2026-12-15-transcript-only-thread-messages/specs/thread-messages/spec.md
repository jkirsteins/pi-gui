## ADDED Requirements

### Requirement: A thread message a stopped run did not take waits for the next run

When the user stops a running thread, a thread message that the run had not taken yet SHALL NOT be dropped and SHALL NOT start a run. It SHALL reach the model with the thread's next run, after that run's first message. The transcript SHALL show it from then on.

Why: a thread message never shows outside the transcript, so a dropped one would vanish without the user ever seeing it.

#### Scenario: A thread message a stopped run did not take reaches the next run

- **WHEN** a thread runs a turn on the user message "first" whose model reply the test holds, the queue is set to a steer thread message S, and the run is stopped
- **THEN** 300 ms after the stop no new model request was made, the session is idle, its queue is empty, and the transcript holds no item with S's content
- **AND** when the user message "next" is then sent, the model's first request of that run ends with "next" and then S's content, each as a user message, S's content appears in it once, and the transcript holds S as a `custom` item of type `pi-gui.thread-message` with the details it was sent with
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a thread message a stopped run did not take reaches the next run" packages/pi-sdk-driver/test/thread-messages.test.mts`

## MODIFIED Requirements

### Requirement: Sending to a running thread queues the message and returns at once

When `send_message_to_thread` targets a thread that is already running, the tool SHALL hand the message to the thread as a steer, so pi delivers it after the thread's current tool calls finish and before its next model call. The tool SHALL return without waiting for the running turn, and report the message as queued.

#### Scenario: Running recipient

- **WHEN** `send_message_to_thread` targets a thread whose current turn is waiting on a model that never answers
- **THEN** the tool returns with status "queued" and a pending message count of at least 1, while the recipient's model request is still pending
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:thread-message-delivery --grep "queues for a running recipient and returns at once"`
