## Why

The desktop answers a phone send, steer or queue with `ok` before it tries to send. A later failure is only logged, so the phone believes every send worked and the text is gone from its box. This is backlog task TASK-473.3.

The window has a related gap. Main knows that a send failed and why, but the shared core is not told. The core only gets the draft that main returns, and it counts every answer with a state as a success. When newer text in the composer blocks the put-back, the core keeps neither the failed text nor its reason. The error still shows in the window, but it is not linked to the message.

Two decisions already made put the window in this change:

- The user decided on 2026-12-26 (in the notes of TASK-473.3) that this task covers the desktop and the phone with the same code in the shared core. No subtask merges with only one surface done, and the window gets the same outcome as the phone.
- The scope note of the workflow for TASK-473 says that the core keeps the failure and its text, so that TASK-473.7 can show it as a failed message with Retry.

## What Changes

- The desktop answers a phone message once, with the truth: `ok` true when pi took it or it is saved in the thread's queue, otherwise `ok` false with the reason. The answer does not wait for the reply to end.
- The shared core keeps each failed message (id, thread, text, reason) on the phone and in the window.
- Interim, until TASK-473.7: the phone puts a failed message's text back into an empty composer and shows the reason. TASK-473.7 replaces this with a failed message in the transcript.
- When pi's process dies before pi took a message, the window now also shows the error and gets the text back. Today that text is lost without an error.

No new protocol message, no protocol version bump, no new view field and no Swift change. Queued messages already show on the phone since protocol version 12; the `message-ids` scenario "Queued messages keep their ids into the transcript and over a restart" checks it.

Not in this change: the message shown at once, Retry, Edit, text back when the connection is lost before the answer, the phone text lost on "Too long to send.", and a message lost in a crash just after pi took it (TASK-473.7); sending while a send is pending (TASK-473.6); attachments back after a failed send, and the phone text lost when an attachment upload fails (TASK-473.24); a queued message lost in a later crash.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-remote-api`: a phone message gets one true answer.
- `composer-send`: a window send that a crash cut off before pi took it is a failed send.
- `shared-client-core`: the core keeps failed messages on both surfaces.
- `remote-client-core`: interim put-back of a failed message's text on the phone.
