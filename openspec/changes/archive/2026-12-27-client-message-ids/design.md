## Context

Today:

- `reconcileQueuedMessagesForStartedUserMessage` in `packages/pi-sdk-driver/src/session-supervisor.ts` links pi's user message to a queued message by exact text.
- Main gives a queued message a `randomUUID()` (`buildQueuedComposerMessage`). The window has a send counter that starts at 1 in each window. The phone has a command counter (`c1`, `c2`) that starts again with the app.
- `handlePhoneCommand` answers ok before the submit starts. TASK-473.3 changes that. This change keeps it.
- A phone start already has the pattern we need: 16 random bytes from the shell, an id made in the core, and that id as the command id (`Event::StartId`, `START_RETRY_SINCE_VERSION`).

### Spike results (pi 1.12.0, the pinned version)

The spikes ran a real pi session against a local HTTP model server.

1. **The id survives in pi's queue.** The id was set on the message object given to `agent.steer`, `agent.followUp` and `agent.prompt`. It came back in `message_start` after a prompt template, after an extension changed the text, for a direct prompt, and after the queue was cleared and built again. Messages with equal text kept their own ids, in order. Two things to handle:
   - An extension's `message_end` hook can replace the whole message. pi then deletes all fields of the object, so the id is lost. Setting it again in the driver's own `message_end` listener works, because pi saves the message right after that listener.
   - An extension can queue its own message while pi still prepares the user's. With `AsyncLocalStorage`, the extension's message got no id and the user's message got the right one.
2. **pi saves the id and gives it back.** The id was in the session file after a reopen, in a fork made in the same project (`createBranchedSession`) and in a fork to another folder (`forkFrom`). The branch and the tree still worked. The chat completions request did not have it. By reading the code, the other built-in APIs copy only known fields, but `pi-messages` posts pi's messages whole. A wrapper around the public `agent.convertToLlm` removed the id from all messages before every request.
3. **A repeat after a restart can be found in the session file.** All entries of the reopened file gave all ids, also after the user went back to an older branch. A scan of the largest session file on this machine took about 40 ms after it was open. So no second store of ids is needed for delivered messages.

### Other work in flight

No open pull request to `jk` raises the protocol version (checked 2026-12-27, PR #275 included). `jk` is at 15, so this change takes 16. If another change takes 16 first, use the next free number in the code, the specs and the README.

PR #275 changes some of the same files. This change does not build on it. Keep edits small in `crates/pi-client-wasm/src/client.rs`, `crates/pi-client-wasm/src/lib.rs`, `crates/pi-remote-core/src/app.rs`, `effects.rs`, `apps/desktop/contracts/client-core.ts`, `desktop-state.ts` and `register-desktop-ipc.ts`.

## Goals / Non-Goals

**Goals:** acceptance criteria 1 to 3 of TASK-473.12 on both surfaces.

**Non-Goals:** see "Not in this change" in the proposal. Messages from agents, schedules, cards and new threads do not get an id from the core.

## Decisions

### 1. The shared core makes the id from 16 random bytes

`crates/pi-client-core/src/message_id.rs`: `pub fn message_id(random: [u8; 16]) -> String` returns `m-` and 32 lowercase hex characters. Hex needs no new crate. The bytes come from the surface, because `pi-client-core` may have no platform dependency.

- **Window:** `sendBegin` gets the bytes as a new last argument. The wrapper in `apps/desktop/contracts/client-core.ts` passes `crypto.getRandomValues(new Uint8Array(16))`. The `Submit` effect gets `message_id`. The numeric `send` stays: it is the window's handle for the pending state.
- **Phone:** see Decision 6.

Not chosen: one random prefix per app start plus a counter. It saves random calls, but the phone would need a random request at start, which an existing pairing scenario forbids.

### 2. The driver writes the id onto pi's message object

New file `packages/pi-sdk-driver/src/compat/pi-message-id.ts`, in the style of `pi-step-end.ts`. It installs once per session, after construction, and wraps public fields of `session.agent`:

- `steer`, `followUp` and `prompt`: when an id is set in an `AsyncLocalStorage`, put it as `clientMessageId` on the first user message, and clear it so it is used once.
- `convertToLlm`: call the inner function, then return each user message that has the field as a copy without it. Never change the stored object.

It exports `withMessageId(id, run)` and `messageIdOf(message)`. The driver uses `withMessageId` at each place that gives pi a user message: the direct prompt in `sendCheckedMessage`, `queueMessageWithPi`, and the prompt that starts a turn from the queue. A thread message keeps its own id in its details.

At `message_start` of a user message the driver keeps its id on the record, next to `userSentFrom`. At `message_end` it writes the id onto the message again.

Not chosen: a separate entry like `pi-gui.sent-from`. It would need its own link to the message, and it does not help with the queue.

### 3. Queue entries are matched by id

`SessionQueuedMessage.id` is the message id. `reconcileQueuedMessagesForStartedUserMessage` finds the queued message whose id is `messageIdOf(message)`. A user message with no id matches nothing. Remove the text match. The tail count in `forgetDeliveredQueuedMessages` stays: it guards a stale list from the app, and it does not use text.

`SessionMessageInput` gets `messageId?`. When the driver queues such a message itself, the queue entry uses that id.

### 4. The transcript entry carries the id

`SessionTranscriptMessage` and main's transcript message get `messageId?`. The driver fills it from `clientMessageId` when it reads the session. Main fills it when it adds the live row (`appendUserMessage`, `appendQueuedUserMessage`). It is a new field, because `id` and `sourceMessageId` already have other meanings: the row's key and pi's entry id.

### 5. Main sends each id once

New file `apps/desktop/electron/conversation/sent-messages.ts` holds, by thread and message id, the sends in progress (their promise) and the accepted ids. Accepted ids are kept in memory, the 100 newest over all threads, like the phone starts. A send in progress is never dropped.

`submitComposerToSession` gets `messageId?`. Before its first `await` it asks this store:

| The id is | The repeat |
| --- | --- |
| in progress | waits for the first send and gets its answer |
| accepted | runs nothing and gets the current state |
| unknown or freed | is sent |

- A send **failed** when the message was not taken: the paths that put the text back or set the thread's error for this send. This includes a refused app command and a terminal-only command. Those paths mark the attempt as failed, like `CardAttempt.refused`. The state alone cannot say it. The id is then freed.
- The fallback from a direct prompt to the queue on "session busy" is inside one send, so it is no repeat.
- An edit of a queued message keeps the queue entry's id. The id of that submit is still remembered, so its repeat adds nothing.
- Slash and shell commands take the same path, so a repeat does not run them twice. They get no transcript id.
- When the caller gives no id, main makes a `randomUUID()` as today. That id also goes to pi, so matching by id works for each queued message.

IPC: `submitComposer` options get `messageId?`. `expectOptionalDeliverOptions` accepts only `^m-[0-9a-f]{32}$`.

### 6. The phone uses the message id as the command id from version 16

`MESSAGE_ID_SINCE_VERSION` is 16, and `SUPPORTED_VERSIONS.max` is 16. The minimum stays 1.

**Phone core:** on version 16 or higher, `act` keeps a checked send, steer or queue, asks for `RandomOperation { len: 16 }`, and goes on in a new `Event::MessageId`. While it waits, send, steer and queue are not allowed, so a double tap sends once. A lost connection or a wrong byte count ends it with "Not sent: the connection was lost." or "Not sent." and gives the text and attachments back when its thread is still open, like a failed upload. When another thread is open they are dropped, because the phone keeps a draft and attachments only for the open thread. The command and its result stay with the thread the send was made in. `start_send_upload` uses the same id as the upload's command. Other commands, and all commands on an older version, keep `c1`, `c2`.

Not chosen: a new field on `Send`, `Steer` and `Queue`. The command id already goes there and back, and phone starts use it the same way.

**Desktop, `handlePhoneCommand`:** for a send, steer or queue with an id of the new format, after the thread is found and before the other checks and the attachments:

1. If the same command is still being answered (for example its attachments are being saved), give the repeat that answer.
2. Else ask main if the thread has the message. If yes, drop the repeat's uploads and answer ok.
3. Else go on as today, with `messageId` in the submit.

Main has the message when the store of Decision 5 has it in progress or accepted, when the thread's queue has it, or when the session file has it. For the last one the driver gets `hasUserMessage(sessionRef, messageId)`, which looks at all entries, not only the current branch. Only phone sends ask the driver. A window loses its ids when the app quits, so it cannot repeat one after that.

An id of another format (an older phone) is never compared. `c1` can come again for another message.

**Transcript and queue:** `TranscriptEntry` gets `message_id`, sent from version 16. `QueuedMessage.id` already exists and now holds the message id.

## Review bar

**What the checks prove**

- One Electron test with a test phone proves the whole path for a queued message: the same id in the queue and the transcript of both surfaces, also after a restart, and a repeat after the restart that sends nothing.
- Two driver tests on the pinned pi prove the match by id when the text changes or is equal, the saved id after a reopen and a fork, and that the model context has no id.
- Unit tests prove one send per id, a free id after a failure, and that an older phone still sends.
- Rust tests prove the id format, the version gate and the JSON.

**What they leave out. Review these by reading.**

- Each failure path in `submitComposerToSession` marks the attempt as failed. The test covers only a rejected driver call. A missed path makes a later retry look accepted while nothing was sent.
- The limit of 100 accepted ids.
- The real phone core and the real desktop never run together in one test. The Electron test uses a scripted phone.
- Requests are checked at the stream function, not on the wire of each provider.
- The waiting send on the phone after a lost connection or a wrong byte count (Decision 6).

## Risks / Trade-offs

- **An extension message in the same async call.** An extension that sends its own user message from inside its input hook for the user's message could take that id. It is rare, and pi has no hook to tell them apart. Accepted.
- **A repeat after a desktop restart that leaves no trace in the thread.** If the user removed the queued message, or an extension handled it, and the desktop then restarted, a repeat from the phone is sent again. Accepted: it needs a lost answer and a restart, and a saved list of ids would be more state to keep.
- **pi writes a session file only after the first reply.** If the app dies before that, the message is gone from the thread too. A repeat then sends it again, which is right.
- **pi fails after it took the message.** The id is freed in main. A repeat from the phone is still found in the session. A repeat from the window would be sent again. No repeat from the window exists today; TASK-473.7 must use a new id when the message is already in the thread.
- **pi code that does not use the wrapper.** Compaction and branch summaries turn the messages into plain text first, so the id is not in their request. When pi picks the real model behind a virtual model for a summary, the router code gets the messages with the field. The router runs in the app, and the field is no secret. Accepted.
- **pi changes these public fields.** The driver tests run against the pinned pi and fail then.

## Migration Plan

No migration. Messages in old session files have no id. An older pi-gui ignores the field. Rollback is a revert.

## Open Questions

None.
