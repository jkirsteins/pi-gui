# Design

## Context

Today main adds the user's row to the transcript only after the session is ready, a reload has settled and a snapshot is saved. The phone waits for the desktop's update. On a failure both put the text back into the composer.

The parts to build on exist. Every message has an id that the core makes. `Outgoing` in `pi-client-core` already knows which message is on its way, waiting or failed. The phone already draws waiting messages after its transcript, and hides one once the desktop shows its id.

## Spike results

All spikes ran on 2026-12-30 in a clone, with pi 1.12.0, through the real window, main and a pi process.

| Question | Result |
| --- | --- |
| Is an accepted message always on disk? | No. pi reports the accept before it writes the user message. An extension's `agent_start` or `message_end` hook runs in between and can take seconds. When the process died there, a sent message was in no composer, no transcript and no session file. |
| Is a queued message safe when pi starts it? | No. It leaves the queue at `message_start`, before the write. When the process died in between, it was in no composer and not on disk, and a row for it stayed on screen. |
| Does Decision 2 fix both? | Yes. The direct message failed with "The pi runtime process exited" and the queued one went back to the composer. |
| Is the queued half of Decision 2 needed while the queued list stays above the composer? | Yes. With only the queue snapshot part taken out, a queued message was lost again when the process died: empty composer, no row, not on disk. With the full fix it was back in the composer. |
| Does Decision 2 break anything? | No. All 389 driver tests pass, and so do the six `queued-messages` core tests and the `remote-api` test that forbids a message in both the queue and the transcript. None had to change. |
| Can a retry with the same id deliver twice? | No. After the loss, two sends at once and a third with one id left one copy on disk. |
| In which order do the pushes of a refused send arrive? | The transcript without main's row comes first, the state and the answer after it. So the window must keep its own row until the answer, or there is a gap. |

## Decisions

### 1. The core decides which own messages show after the transcript

`outgoing.rs` gets one function that takes the thread, and the message ids in the host's transcript and in the host's queue. It gives the rows that show after the transcript: first the failed ones, then those being sent or waiting, each group oldest first. A row has its message id, text, attachments, state, reason and the actions it offers.

- A message whose id is in the host's transcript or queue has no row of its own. So there is never a duplicate, whatever order the updates come in.
- This is also the whole rule for a message sent while a turn runs: it shows as "Sending", and when its id is in the host's queue, the list above the composer shows it instead. TASK-473.23 replaces this rule when it moves the queued messages into the transcript.
- A message on its way keeps its row until the host answers, also when main's row came and went before a refusal.
- The rows come after a streaming reply and after the "Working" line. pi has not read these messages yet, so they are not part of the turn above them.
- The phone keeps the view field `waiting`, and gets `failed`. `waiting` now also holds messages on their way over an open connection.

`MAX_FAILED` goes away: a failed message leaves only through Retry, Edit, the removal of its thread or the end of the pairing. While a queued message is being edited, failed rows do not offer Edit, because the composer is in use.

Alternative: keep a failed row at the place where it was sent. Rejected. It needs an anchor that survives reloads, forks and compaction, and a failed message far up in the transcript is easy to miss.

### 2. The driver says "taken" only when pi has saved the message

All in `packages/pi-sdk-driver/src/session-supervisor.ts`:

- When pi's `preflightResult` says `started`, keep the accept callback on the record. Call it in a microtask after the user `message_end`, when pi has written the message. A message that an extension handled itself is reported at once, as today.
- At the user `message_start`, a queued message becomes `startingQueuedMessage` and its id counts as started, so Steer, Edit and Delete answer "The queued message is gone." as today.
- The queue in every snapshot includes `startingQueuedMessage`. It leaves at the user `message_end`, together with `queuedMessageStarted`. This also covers a queued message that starts an idle thread, which today is in no list until pi starts it.
- When such a start fails, clear `startingQueuedMessage` before the queue is published. Otherwise the message shows twice.

The queued list above the composer therefore shows a starting message until pi has saved it. This half is here for the crash, not for the list: main moves to the composer only what its queue still holds.

So a process that dies before the write makes a sent message an ordinary failed send on both surfaces, and leaves a queued one in the queue, which the existing crash rule moves to the composer. The desktop and the phone need no rule of their own for this case.

Alternative: look for the id with `hasUserMessage` after a crash. Rejected. It needs a second path in main, and main has already dropped the text by then.

### 3. Main keeps the desktop's failed messages

Image data lives in main and not in the window, so main keeps the failed message. When a message the user sent from the window fails, main stores its id, text, reason and attachments per thread, clears the draft it was sent from, and does not record a thread error. The state gets `failedMessages` for the open thread, next to `queuedComposerMessages`. The list is saved like the drafts, and its images go into the attachment store. There is no limit on the number. Removing a thread removes them.

- Retry calls `submitComposer(text, { messageId, retry: true })`. Main takes the text and the attachments from its list, leaves the composer alone, and uses the same id. `SentMessages` already sends one id once. Retry is off while another send of the thread is pending.
- Edit calls a new `editFailedMessage(messageId)`. Main puts the attachments before those in the composer and drops the message. The core puts the text above the composer's text, with a blank line between, by the rule for an overtaken queue edit.
- If the call to main itself fails, main has nothing. The core then keeps the failed message in memory with its text. The attachments are still in the composer, because main never took them.

A slash command that the thread knows, a shell command and an edit of a queued message keep today's path. Main decides with the check it uses now.

### 4. The phone keeps its own failed messages

`Outgoing.failed` stays the list. It keeps the attachments of a failed message in memory for Retry and Edit. It is saved in the store of the waiting messages, with the same owner rule, so another pairing never gets it. "Too long to send." makes the message failed.

A phone message with attachments is not written to the phone's storage today, and this change keeps that. After a restart, such a failed message still has its text. Its reason says that the attachments are gone, and it offers Edit only, so Retry never sends it without them.

Retry without a connection makes the message wait like any other.

`put_back_failed` and the composer errors for failed messages go away. A refused upload keeps today's path until TASK-473.24.

### 5. No gap when the host takes over

- Phone: the desktop answers a message only after its own state shows it, in the transcript or in the queue. The phone view then sends the update that is due before the answer. Today it can hold that update for up to 50 ms, so the row would blink.
- Window: the core reads the queue from the same state that the list draws (`queuedComposerMessages`, follow-ups only), so the row and the list change in one render. A steer is not in that list; main puts it in the transcript, which ends its row.
- The move of a queued message from the list into the transcript, when pi has saved it, stays as it is. The list drops it just before the transcript adds it. TASK-473.23 owns that step.
- Window rows have the message id as their key, for the core's row and main's row, so the element stays when the state changes.

### 6. The window

`conversation-timeline.tsx` adds the core's rows after the turns are built, so the "Worked for" marks and the change card do not count them. The rows sit in the same scroll area and keep the class `timeline-item--user`. `queued-composer-messages.tsx` does not change.

### 7. The phone screens

`ThreadScreen.swift` draws failed and waiting rows after the last message, in one style. `QueuedMessages.swift` does not change. The slide transition in `MessageView.swift` never runs; remove it.

## Risks

- **A send stays "Sending" longer when an extension's `agent_start` or `message_end` hook is slow.** The message is not saved until then, so this is true.
- **Extensions or tests that read the queue between `message_start` and `message_end`** now see the starting message in it. The tests show no such case. Steer, Edit and Delete answer "The queued message is gone." in that time, as they do today for a started message.
- **A message sent while a turn runs shows at the end of the transcript and then moves to the list above the composer.** This is a visible jump until TASK-473.23 is done.
- **A failed row at the end stays below newer messages.** The user removes it with Retry, or with Edit and an empty composer.

## Size

About 2,300 changed lines, of which about 950 are tests: driver 80, core 310, window and main 580, phone core 290, iOS 110. The first version, with the queued rows, was about 2,800.

The change has 18 scenarios: 8 are new, and 10 are existing ones whose requirement changes. That is more than 12, but it is one step already. On 2026-12-30 the workflow lead decided to split by state: sent and failed messages here, queued rows in TASK-473.23, which rebuilds the queue in the core. A further split between the desktop and the phone is not possible, because the user wants both surfaces in one merge. A split between sent and failed messages would leave a refused message with no row and no text.

## Review bar

The scenario checks prove:

- In the real desktop app: a held send shows its row within 150 ms, and the same element becomes the confirmed message, once.
- In the real desktop app with a real pi process: a refused message with an image stays as a failed row, survives a restart, is delivered once with its image by Retry, and moves into the composer by Edit. When the pi process dies before saving a message, a sent one becomes a failed row and a queued one goes back into the composer.
- On the iOS simulator with the fake desktop: the sending and failed rows show, and Retry and Edit work.
- In the shared core, through both adapters: no duplicate and no gap in each order of updates, also when the message goes into the queue, and the rules for Retry and Edit.
- In the phone core: failed messages survive a restart, end with the pairing, and keep their attachments only as long as needed.
- Between the desktop and a test phone: the update with the message comes before its answer.

They leave out, as accepted risk:

- Colours, spacing, fonts, animation, and flicker inside one frame. The checks read elements and state, not pixels.
- The 150 ms on the phone. The core test shows that the row is in the first view after the tap; the simulator test shows that it is drawn.
- A desktop older than protocol version 16. It has no message ids, so a Retry after a lost connection can deliver twice there.
- The phone app being killed while a message is on its way over an open connection.
- The text of a phone message whose upload the desktop refuses. It is lost today, and TASK-473.24 fixes it.
- The jump of a message from the transcript to the queued list, until TASK-473.23.
- Failed messages of one surface on the other. Each surface shows only its own.
- The first message of a new thread.
