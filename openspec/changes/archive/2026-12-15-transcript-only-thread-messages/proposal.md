# Proposal

## Why

pi-gui sends some messages into threads by itself: the epic workflow's subtask questions, its "subtask ended without a merge" notices, the brief for a new subtask lead, and the "pi-gui stopped while this thread waited for an answer" notice. They go in as plain text with no sender. So they show as the user's own queued row (with Steer, Edit and Delete) and then as the user's own bubble. The user sees long messages they never wrote, and can edit text the workflow needs, such as the question id (backlog task TASK-376).

Messages between threads (`send_message_to_thread`) already render as collapsed rows in the transcript, but they still show in the queued list above the composer while they wait, and after a crash they are moved into the composer. The user wants every message from a thread or from pi-gui to appear only in the transcript.

## What Changes

- The four app-sent messages become thread messages with an app sender. Their rows read `From epic workflow <parent>, subtask <subtask>` (question, ended notice), `From epic workflow <parent>` (brief) or `From pi-gui` (cut-off notice). Where a real thread is behind the message, the expanded row's sender opens it while it exists and is not archived.
- The subtask question notice starts with its `Question: ...` line, so the row's one-line summary shows the question. The full text still reaches the model.
- Every thread message (from `send_message_to_thread`, run-ended notices, and the four app-sent ones) shows only in the transcript: never in the queued list, never in the composer, no Steer, Edit or Delete.
- A thread message to a running thread steers it: pi hands it over after the current tool calls, before the next model call. To an idle thread it starts a run, as today.
- **BREAKING** (agent tool): `send_message_to_thread` loses its `urgent` option. Every message now behaves as an urgent one did.
- After a pi process crash or Restart pi, a thread message the thread had not received is not moved into the composer. It is held out of sight and goes to the model with the thread's next run. It is never sent on its own. The user's own queued messages still move into the composer.
- After Stop, a thread message the stopped run had not taken is held the same way instead of being dropped.
- A lead whose first message is the workflow's brief (now a thread message) still becomes the task lead.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `thread-message-rows`: the row summary names app senders; the sender opens the thread the app recorded; thread messages never show in the queued list or the composer; the two queued-row requirements are removed.
- `thread-messages`: details may name an app sender; a running recipient is steered; a thread message cut off by Stop waits for the next run.
- `child-thread-control`: the urgent requirement becomes "a message reaches a running thread before its run ends", with no `urgent` option.
- `child-completion-notice`: a running parent is steered by the notice instead of getting a queued follow-up.
- `same-project-threads`: a message to a running sibling adds no queued row; the queued-row scenario is removed.
- `runtime-recovery`: thread messages are held for the next run after a crash or Restart pi instead of moving into the composer.
- `epic-workflow`: workflow messages are thread messages from the epic workflow; the question notice leads with the question; a lead started by a thread message still leads.
- `user-questions`: the cut-off questions notice is a thread message from pi-gui.

## Impact

- `packages/session-driver/src/thread-message.ts`: details gain an optional app sender; thread ids become optional for app messages.
- `packages/pi-sdk-driver/src/session-supervisor.ts`, `pi-sdk-driver.ts`, `process/protocol.ts`: a new session method that holds thread messages for the next run; Stop holds unstarted thread messages.
- `apps/desktop/electron/runtime/runtime-families.ts`: held thread messages are handed to the thread's next process before its first request.
- `apps/desktop/electron/application/app-store.ts`: workflow and cut-off delivery wiring; crash recovery splits user and thread messages; the queued list excludes thread messages.
- `apps/desktop/electron/conversation/app-store-composer.ts`: thread messages queue as steer; the `deliverAs` option of background delivery goes away.
- `apps/desktop/electron/orchestration/*`: `urgent` removed from the tool, its schema, its prompt guideline and its bridge.
- `apps/desktop/electron/workflows/app-store-workflows.ts`: senders passed with each message; question notice line order.
- `apps/desktop/contracts/thread-message.ts`, `apps/desktop/src/features/conversation/thread-message-row.tsx`, `timeline-item.tsx`, `queued-composer-messages.tsx`: app sender labels; the queued list loses its thread-message branch.
- `plugins/lifecycle/extensions/lifecycle.ts`: role assignment also on a run started by a thread message.
