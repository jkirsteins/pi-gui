## Why

In a lead thread, messages from child and worker threads look like the user's own chat bubbles. The user said: "communication with child threads should not pretend it's in my chat", and asked to collapse these messages or reduce their noise.

There are three causes:

1. `send_message_to_thread` delivers a message to a thread in the caller's own worktree (parent, child, or another thread there) exactly as written, with no origin. Only threads outside the caller's worktree get the app-written header `[Message from project "..." in thread "..." titled "..."]`.
2. The "Worker run ended" notice that the app sends a parent goes in as a plain user message.
3. The timeline draws every user message as the user's bubble. A message with the header only gets a small "From thread X" label above the bubble.

The model has the same problem. The lead's model gets worker reports as plain user turns, so it cannot reliably tell a worker's report from the user's words. The lifecycle rules say that a message from another thread is never the user's approval.

## What Changes

- A message that one thread sends another is no longer a user message. The app delivers it as a pi custom message of type `pi-gui.thread-message`, stored in the session file as a `custom_message` entry. Its structured `details` record the sender: workspace id and session id (the id the receiver replies to), project, the thread title at send time (none for another project), the kind (message or run-ended notice), a per-message id, and for a notice the run status. Only the app writes these messages.
- This covers `send_message_to_thread` in every direction (child to parent, parent to child, threads in one worktree, other worktrees, other projects) and the "Worker run ended" notice. All of them now take one background delivery path, which leaves the receiver's composer draft and queue edit alone. An idle receiver starts a turn on the message. A running receiver gets it as a steer or a follow-up, as `urgent` says today.
- The model still reads where a message came from. pi sends a custom message's content to the model as a user turn, and that content starts with the existing origin header `[Message from project "..." in thread "..." titled "..."]`, followed by the body. Cross-project messages keep the header without a title. `send_message_to_thread` keeps refusing a body that starts with the header, and keeps refusing a body that starts with `!`.
- The driver queues thread messages with pi's custom-message queue and marks each one delivered by its id. Queued thread messages carry their details through the driver and the app, so the queued list knows them without reading text.
- The timeline draws a thread message as a muted, left-aligned, one-line row instead of a user bubble. The row shows a chevron, the sender ("From thread <title>" or "From project <project>") and the first line of the body. For a run-ended notice it shows "Run ended: <status>", from the recorded status.
- The row is always collapsed when it is first drawn. A click expands it into a quiet card with the same header line and the full body, rendered as markdown. The sender in the card's header opens the sending thread while that thread exists and is not archived. The expand state is not saved.
- A queued thread message shows the same muted one-line summary in the queued message list, without an Edit button.
- The timeline and the queued list decide "row or bubble" only from the message kind and its recorded details, never from text. A person's own message is always a bubble, whatever its text or attachments.
- A thread message starts a new turn for the "Worked for" markers, and it counts as unanswered input when the run status is read, as a user message does.

Out of scope:

- Old transcripts are not migrated. A user message saved before this change whose text starts with the origin header shows as a normal bubble with its full text, as do messages that never had a header.
- Messages from scheduled tasks ("Sent by scheduled task") and the user's own messages look as before.
- The brief that `create_child_thread` gives a new child, and messages that an epic workflow sends to its workflow thread, are not changed.
- An installed extension can still write a `pi-gui.thread-message` custom message, as it can write a `pi-gui.card`. This change guards against text from a person or a model, not against extensions.
- `read_thread` shows a thread message as `[pi-gui.thread-message] <content>`, like other custom messages.

## Capabilities

### New Capabilities

- `thread-message-rows`: how the timeline and the queued message list show a message that another thread sent, and that a person's own message is always a bubble.

### Modified Capabilities

- `thread-messages`: a message that `send_message_to_thread` delivers, and a run-ended notice, is recorded as a `pi-gui.thread-message` custom message with its sender in structured details. The details survive reopening the session, and queued thread messages are delivered as steer or follow-up, once each.
- `same-project-threads`: a message to a thread in the caller's own worktree is a thread message whose content carries the origin header with the sender's title. The requirement that such messages arrive exactly as written is removed.
- `child-completion-notice`: the notice is a thread message of kind run-ended from the worker, and its content starts with the origin header that names the worker thread.

## Impact

- `packages/session-driver`: new `src/thread-message.ts` with `THREAD_MESSAGE_CUSTOM_TYPE`, the `ThreadMessageDetails` type and `readThreadMessageDetails`, exported from `src/index.ts`. `src/types.ts` adds an optional `threadMessage` to `SessionMessageInput` and `SessionQueuedMessage`. `src/transcript.ts` adds it to `SessionTranscriptCustomMessage`. The details type now lives here, so the driver and the app share it.
- `packages/pi-sdk-driver`: `src/session-supervisor.ts` sends a thread message with pi's `sendCustomMessage`, queues it as a steer or follow-up, and marks it delivered by its id. `src/session-supervisor-utils.ts` adds the details to custom transcript items, and `lastRunOutcome` counts a thread message as input.
- `apps/desktop/contracts/thread-message.ts`: the header functions are renamed for their wider use (`formatThreadMessage`, `parseThreadMessage`). `threadMessageBody` and `summarizeThreadMessage` build the row's text from the details. `apps/desktop/contracts/desktop-state.ts` adds `threadMessage` to `QueuedComposerMessage`.
- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: `sendMessageToThreadToolResult` delivers every message with details through one background path, and finds the started message by its id. `sendChildNotice` sends the notice with details. `apps/desktop/electron/orchestration/child-completion-notice.ts` takes its prefix from the contracts module.
- `apps/desktop/electron/conversation/app-store-composer.ts` (`deliverBackgroundInstruction` takes the details), `app-store-timeline.ts` (no extra user row for a started thread message) and `apps/desktop/electron/application/app-store-utils.ts` (queued messages keep their details).
- `apps/desktop/src/features/conversation/`: a new row component `thread-message-row.tsx`, a new hook `hooks/use-openable-threads.ts`, and changes to `timeline-item.tsx`, `conversation-timeline.tsx`, `timeline-layout.ts`, `timeline-turns.ts` and `queued-composer-messages.tsx`. `apps/desktop/src/app/App.tsx` passes the thread opener. Styles in `apps/desktop/src/styles/timeline.css`, `main.css` and `scheduled-tasks.css`.
- pi does not run an extension's `input` hook for a custom message, so extensions no longer see thread messages there. They still see the turn start (`agent_start`).
- A receiver that cannot start its turn may now report "Unknown provider" in the `send_message_to_thread` error. pi's `prompt()` checks the API key before it starts a run, but `sendCustomMessage` does not, so the failure now comes from pi's model runtime. The tool still returns an error and does not report the message as sent.
- Tests:
  - New: `packages/pi-sdk-driver/test/thread-messages.test.mts`.
  - Changed: `packages/pi-sdk-driver/test/session-supervisor-utils.test.mts`, `apps/desktop/tests/unit/thread-message.spec.ts`, `apps/desktop/tests/core/same-project-thread-messages.spec.ts`, `apps/desktop/tests/core/child-completion-notice.spec.ts` and `apps/desktop/tests/core/cross-project-thread-messages.spec.ts`.
  - Matchers only: `apps/desktop/tests/core/child-parent-flag.spec.ts` (it waits for `agent_start` instead of `input`) and `apps/desktop/tests/core/thread-message-delivery.spec.ts` (it also accepts "Unknown provider").
