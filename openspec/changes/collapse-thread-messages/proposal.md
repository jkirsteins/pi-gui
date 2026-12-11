## Why

In a lead thread, messages from child and worker threads look like the user's own chat bubbles. The user said: "communication with child threads should not pretend it's in my chat", and asked to collapse these messages or reduce their noise.

There are three causes:

1. `send_message_to_thread` delivers a message to a thread in the caller's own worktree (parent, child, or another thread there) exactly as written, with no origin. Only threads outside the caller's worktree get the app-written header `[Message from project "..." in thread "..." titled "..."]`.
2. The "Worker run ended" notice that the app sends a parent goes in as a plain user message.
3. The timeline draws every user message as the user's bubble. A message with the header only gets a small "From thread X" label above the bubble.

The model has the same problem. The lead's model gets worker reports as plain user turns, so it cannot reliably tell a worker's report from the user's words. The lifecycle rules say that a message from another thread is never the user's approval.

## What Changes

- Every message that the app delivers into a thread on behalf of another thread starts with the app-written origin header. This covers `send_message_to_thread` in every direction (child to parent, parent to child, threads in one worktree, other worktrees, other projects) and the "Worker run ended" notice. Messages inside one project name the sending thread's title and its `<workspaceId>:<sessionId>` id. Cross-project messages keep today's header, which names the project and the thread id. The header format does not change; only more messages carry it.
- `send_message_to_thread` keeps refusing a message that starts with the header. It also keeps refusing a message that starts with `!`, now by checking the body before it adds the header.
- The timeline draws a message with the header as a muted, left-aligned, one-line row instead of a user bubble. The row shows a chevron, the sender ("From thread <title>" or "From project <project>") and the first line of the message. For a "Worker run ended" notice it shows "Run ended: <status>" instead of the first line.
- The row is always collapsed when it is first drawn. A click expands it into a quiet card with the same header line and the full message, rendered as markdown. The sender in the card's header opens the sending thread while that thread exists and is not archived. The expand state is not saved.
- A queued message with the header shows the same muted one-line summary in the queued message list.

Out of scope:

- Old transcript messages without a header stay as they are. There is no migration and no guessing.
- Messages from scheduled tasks ("Sent by scheduled task") and the user's own messages look as before.
- The brief that `create_child_thread` gives a new child, and messages that an epic workflow sends to its workflow thread, are not changed.

## Capabilities

### New Capabilities

- `thread-message-rows`: how the timeline and the queued message list show a message that another thread sent.

### Modified Capabilities

- `same-project-threads`: a message to a thread in the caller's own worktree now carries the origin header with the sender's title. The requirement that such messages arrive exactly as written is removed.
- `child-completion-notice`: the notice starts with the origin header that names the worker thread.

## Impact

- `apps/desktop/contracts/thread-message.ts`: the functions are renamed for their wider use, and a new pure function builds the row's one-line summary.
- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: `sendMessageToThreadToolResult` adds the header for every target and checks the body for `!`. `sendChildNotice` adds the header to the notice.
- `apps/desktop/src/features/conversation/`: a new row component, `timeline-item.tsx`, `conversation-timeline.tsx`, `timeline-layout.ts`, `queued-composer-messages.tsx`. `apps/desktop/src/app/App.tsx` passes the thread opener. Styles in `apps/desktop/src/styles/`.
- Tests: `apps/desktop/tests/unit/thread-message.spec.ts`, `apps/desktop/tests/core/same-project-thread-messages.spec.ts`, `apps/desktop/tests/core/child-completion-notice.spec.ts`. Other core tests whose scripted model compares a delivered message to its exact text are updated.
