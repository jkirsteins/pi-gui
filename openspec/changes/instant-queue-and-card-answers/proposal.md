## Why

After the user answers a card, or changes a queued message or an attachment, the app waits for the host before it shows anything. On the phone, one card answer can block the next card for minutes although the phone is connected. A queued message leaves the transcript for a separate list and later jumps back.

The user asked for SMS behaviour: a message is in the transcript at once and stays there, and a failure shows with a retry. The user also asked that card answers go out at once and show as pending until they are confirmed. This is backlog task TASK-473.23.

## What Changes

On the desktop and on the phone, with one set of rules in the shared Rust core:

- A queued message stays in the transcript from Enter until the agent takes it. It is marked "Queued" and has Steer, Edit and Delete. The separate list above the message box goes away. The "Editing queued message" bar stays at the message box.
- Steer, Edit and Delete of a queued message show their result at once, and so do adding and removing an attachment.
- A card answer (option, text or both) closes the card at once, shows as "Sending" until it is confirmed, and never blocks the next card.
- When one of these fails, the earlier state comes back with the error. No text and no image is lost.
- The Mac confirms a phone's card answer when the thread has taken it, not when the whole turn ends. When the thread refuses the text, the phone now gets the error. Today it gets "ok".
- On the phone, a card answer given with no connection waits and goes out after the reconnect. An answer that was on its way when the connection dropped goes out again and never acts twice. When the card is closed by then, the phone says so and keeps the text.
- A failed edit of a queued message keeps the draft from before the edit, and a failed edit or command keeps an image that was added during the send. Both are lost today.

Not in this change:

- A waiting card answer that survives the end of the phone app. It comes back when the user loses a long answer this way.
- Queue changes on the phone with no connection. They come back when the user asks.
- A second send while one is pending (TASK-473.6), attachments of sent messages on the phone (TASK-473.24), photos that are still loading (TASK-473.41) and queued messages that are lost when the app is killed (TASK-473.42).
- Changing the attachments of a queued message on the phone. They stay with the message. This is its own subtask of TASK-473.
- What Steer, Edit and Delete do, which messages allow them, the queue order, and the rule that the first answer to a card wins.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sent-messages`: queued messages and their changes show in the transcript.
- `user-questions`: a card answer is pending and does not block. A failed one loses nothing.
- `composer-send`: a failed edit or command keeps every text and image.
- `action-feedback`: queue, attachment and card actions show their result and not only a pending mark.
- `desktop-remote-api`: when a phone's card answer is confirmed, and what a repeated one does.
- `remote-client-core`: card answers wait for the connection, and queue actions block only their own message.
- `remote-protocol`: version 20, the id of a card answer, and the mark of a steering message.
- `message-ids`: a started message is known until its transcript entry shows.
- `thread-message-rows`: the wording for queued rows in the transcript.
- `ios-app`: the rows on the phone.

## Impact

- `crates/pi-client-core`, `crates/pi-client-wasm`, `crates/pi-remote-core`, `crates/pi-remote-protocol`.
- `packages/pi-sdk-driver`: when a started message leaves the queue.
- `apps/desktop/electron`: card answers, queue changes, the phone view.
- `apps/desktop/src/features/conversation`: queued rows and card answers. The separate list is removed.
- `apps/ios/Pi/Views`.
- A phone and a desktop of different versions still work together. Without version 20 on both sides, an answer that was on its way at a connection loss is not sent again.
