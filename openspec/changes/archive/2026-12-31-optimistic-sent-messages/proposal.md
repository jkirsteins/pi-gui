## Why

When the user sends a message, it leaves the composer and shows in the transcript only later. Until then nothing shows that it exists. This can take seconds. When a send fails, the text jumps back into the composer.

The user asked for SMS behaviour: the message moves into the transcript at once, and a failed one stays there with a red "Failed to send" and a retry, like iMessage. This is backlog task TASK-473.7.

## What Changes

On the desktop and on the phone, with one set of rules in the shared Rust core:

- A sent message shows at the end of the transcript at once, marked "Sending". The confirmed message takes its place, with no duplicate and no gap.
- A message that fails stays in the transcript with a red "Failed to send", the reason, Retry and Edit. It no longer goes back into the composer on its own.
- Retry sends the same message with its attachments, and never delivers it twice. Edit moves its text and attachments into the composer, above text that is already there.
- Failed messages are still there after the app restarts. On the desktop, so is a message that was on its way when the app ended.
- A message sent while a turn runs also shows as "Sending" at once. When the host has it in its queue, the list above the composer shows it instead.
- On the phone, a message that is too long to send becomes a failed message with its text.
- A message that pi accepted but did not save before its process died becomes a failed message. Today it is lost. A queued message in the same case goes back to the composer, like every queued message after a crash.
- The phone's interim put-back is removed.

Not in this change:

- Queued messages in the transcript. The list above the composer, its actions and the "Editing queued message" bar stay as they are. This moved to TASK-473.23 by the decision of 2026-12-30.
- A second send while one is pending (TASK-473.6).
- Queue actions that show their result early, and typed card answers (TASK-473.23).
- Upload progress, errors per attachment, and what a refused upload does on the phone (TASK-473.24).
- The first message of a new thread.
- Slash commands, shell commands and edits of a queued message. When one is refused, its text stays in or returns to the composer with the error, as today.

## Capabilities

### New Capabilities

- `sent-messages`: how sent and failed messages show in the transcript on both surfaces.

### Modified Capabilities

- `composer-send`: a failed message no longer goes back into the composer. Commands still do.
- `message-ids`: a failed send leaves a failed message instead of a thread error, and the queue keeps a starting message until pi has saved it.
- `shared-client-core`: failed messages have no limit and stay until Retry or Edit.
- `remote-client-core`: waiting messages that cannot be sent end as failed messages in the transcript.

## Impact

- `crates/pi-client-core`, `crates/pi-client-wasm`, `crates/pi-remote-core`: the rules and both adapters.
- `packages/pi-sdk-driver`: when a message counts as taken, and when a queued message leaves the queue.
- `apps/desktop/electron`: keeping and saving failed messages, Retry and Edit, and the phone's update before its answer.
- `apps/desktop/src/features/conversation`: the rows.
- `apps/ios/Pi/Views`: the failed row.
- No change to the phone protocol.
- `true-send-result` is merged but not archived. The first task archives it. This change removes three requirements that it adds.
