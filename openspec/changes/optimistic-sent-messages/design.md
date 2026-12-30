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

The second set ran on 2026-12-30 for review fix round 1, in a clone of the pull request's head `9ba69d582`.

| Question | Result |
| --- | --- |
| Does the user `message_end` prove that pi saved the message? | No. With a failed write (ENOSPC) pi goes on, and `sendUserMessage` resolves. pi takes the entry out of the session again. In a microtask after `message_end`, the session's leaf entry is the same message object only when the write worked. |
| Can a saved queued message come back to the composer? | Yes. A process killed right after the save left "die saved" on disk and in the composer. With the ids read from the session file, only the unsaved message came back. |
| Does the text move from the draft to the message in one write? | Yes. The app was killed while a message was on its way. `ui-state.json` had the message and no draft. The next start showed it once, as failed, with its image. Retry delivered it once. |
| What if `ui-state.json` cannot be written? | Nothing is lost. The failed row shows. After a kill, the older file still has the draft, and its image is still saved: both were back in the composer. When the disk works again before the quit, the quit saves the failed row. |
| What if the app quits during a slow write? | The quit waits. The next start had both failed rows. |
| pi has the message, but the app died before it noted that? | The next start found the id in the session file. It showed the message once, not as failed, and dropped its saved text. |
| Whose image is it? | Removing a composer image, and sending a new message with an image, left only the failed message's image in the thread's file, and no backup. Edit and then a kill: text and image were in the composer. Removing that image left none. |
| A thread removed while its failure is being saved? | No text in `ui-state.json` and no attachment file. An `AttachmentStore` test with a removal during the first write also left no file. |
| Do other tests break? | The desktop unit tests and the driver tests pass, once four test fakes know the new functions. One driver test and one unit test failed under high machine load and passed alone. The `sent-messages` tests and the crash tests of `runtime-process` pass. |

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

- **What "saved" means, in one place.** pi writes the user message right after the user `message_end`, and takes it out of the session when the write fails. So a microtask after that event compares the session's leaf entry with the message. The same object means saved. Nothing else in the driver decides this.
- When pi's `preflightResult` says `started`, keep the accept callback on the record. Call it when the message is saved. When pi's prompt returns and the callback was not called, the send fails with "pi could not save the message." A message that an extension handled itself is reported at once, as today.
- At the user `message_start`, a queued message becomes `startingQueuedMessage` and its id counts as started, so Steer, Edit and Delete answer "The queued message is gone." as today.
- The queue in every snapshot includes `startingQueuedMessage`. It leaves by the table below. This also covers a queued message that starts an idle thread, which today is in no list until pi starts it.
- When such a start fails, clear `startingQueuedMessage` before the queue is published. Otherwise the message shows twice.

What ends a starting queued message:

| End | What happens |
| --- | --- |
| pi saved it | It leaves the queue, together with `queuedMessageStarted`. |
| An extension handled it | It leaves the queue, and the driver publishes the queue. |
| pi could not save it | It goes back to the front of the queue. It starts again only after the user's next action, as after any failed queued start. |
| The process died | Main reads the message ids in the session file. It moves only the messages that are not there to the composer. |

Main reads the file itself, without a pi process, because after a crash no process may start until a thread is used. When the file cannot be read, all messages go to the composer: a double text is better than a lost one. When a paused thread resumes, the driver skips queued messages that the session already has, as it does for thread messages.

The queued list above the composer therefore shows a starting message until pi has saved it. This half is here for the crash, not for the list: main moves to the composer only what its queue still holds.

So a process that dies before the write makes a sent message an ordinary failed send on both surfaces, and leaves a queued one in the queue, which the existing crash rule moves to the composer. The desktop and the phone need no rule of their own for this case.

Alternative: only look for the id after a crash, and leave the driver as it is. Rejected. Main has already dropped the text of a sent message by then.

### 3. Main keeps the desktop's messages that pi has not taken

Image data lives in main and not in the window, so main keeps the failed message. The rule: **a message that pi has not taken stays in the saved data that the app already has.**

- **Text.** `ui-state.json` gets `unsentMessagesBySession`, next to the drafts: id, text, attachment ids, and the reason once it failed. When the send takes the text out of the draft, the message goes in, in the same change. So one atomic write has the text in one place or the other.
- **Images.** They stay where the composer saved them: in the thread's file in the attachment store. The file holds the images of the composer and of the thread's unsent messages. Every write of the file writes both. Sending, failing and Edit write no image.
- **End.** When pi or the queue has the message, main first saves `ui-state.json` without it, and then the file without its images. A write that drops an image also drops the backup that still has it.
- **Failure.** The message gets its reason. Main does not record a thread error. When the save fails, the message stays in memory, and the next save or the quit writes it.
- **Start.** Main reads the message ids in the session file. A message that is there is dropped. Every other one is failed. One that has no reason was on its way: "The app closed before the message was sent."
- **Removing a thread** drops its messages with its draft. The removal of the attachment file waits for the writes of that file. A failure that comes after the removal is not kept.

The state gets `failedMessages` for the open thread, next to `queuedComposerMessages`: the unsent messages with a reason. There is no limit on the number.

**This differs from the user's answer on 2026-12-30 in one point.** The answer was: images in the existing attachment store, and only references in the failed-message file. The references are in `ui-state.json` instead, and there is no failed-message file. With two files, one write can work and the other fail, and then the text is in neither. The rest of the answer holds. The attachment store has no cleanup per image: it only removes the file of a thread that is gone. So nothing removes an image that a failed message uses.

No saved data in the old form exists, so there is no migration.

- Retry calls `submitComposer(text, { messageId, retry: true })`. Main takes the text and the attachments from its list, leaves the composer alone, and uses the same id. The message stays in the list until pi has it. `SentMessages` already sends one id once. After a restart its list is empty, so main first asks whether the queue or the session has the id. Retry is off while another send of the thread is pending.
- Edit calls a new `editFailedMessage(messageId, draft)`. The core puts the text above the composer's text, with a blank line between, by the rule for an overtaken queue edit, and gives main the result. Main sets this draft, puts the attachments before those in the composer and drops the message, in one change. Each message has its own action key, so Edit on a second message does not wait for the first.
- Retry and Edit name the thread as well as the message. The core takes a failed message only for its own thread, so a late tap after a thread switch does nothing.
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
- **`ui-state.json` holds the text of a removed message in its backup until the next save.** This is so for drafts today. Images are not in that file.
- **Extensions or tests that read the queue between `message_start` and `message_end`** now see the starting message in it. The tests show no such case. Steer, Edit and Delete answer "The queued message is gone." in that time, as they do today for a started message.
- **A message sent while a turn runs shows at the end of the transcript and then moves to the list above the composer.** This is a visible jump until TASK-473.23 is done.
- **A failed row at the end stays below newer messages.** The user removes it with Retry, or with Edit and an empty composer.

## Size

About 2,300 changed lines, of which about 950 are tests: driver 80, core 310, window and main 580, phone core 290, iOS 110. The first version, with the queued rows, was about 2,800. The pull request before review had 2,816 lines added and 639 removed.

Review fix round 1 adds about 440 lines of code and removes about 280, by the spike: driver 90 added, core 15, main and window 335. The store part grows by about 110 lines net, because it now also keeps a message that is on its way. Tests: about 250 lines.

The change has 20 scenarios: 10 are new, and 10 are existing ones whose requirement changes. That is more than 12, but it is one step already. On 2026-12-30 the workflow lead decided to split by state: sent and failed messages here, queued rows in TASK-473.23, which rebuilds the queue in the core. A further split between the desktop and the phone is not possible, because the user wants both surfaces in one merge. A split between sent and failed messages would leave a refused message with no row and no text.

## Review bar

The scenario checks prove:

- In the real desktop app: a held send shows its row within 150 ms, and the same element becomes the confirmed message, once.
- In the real desktop app with a real pi process: a refused message with an image stays as a failed row, survives a restart, is delivered once with its image by Retry, and moves into the composer by Edit. When the pi process dies before saving a message, a sent one becomes a failed row and a queued one goes back into the composer. One that was saved does not come back.
- In the real desktop app, killed while a message is on its way: the message is there after the start, it is delivered once, and its image is in no saved attachment file after that.
- In the driver with real pi: a message that pi could not write, or that an extension handled, is never reported wrongly.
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
- A disk that stays full until the app is killed. The message is then back as the draft with its images, and not as a failed row.
- A message that pi saved just before its process died, when the answer did not arrive. Its failed row hides behind the transcript's row, and its saved text and image go at the next start.
- Failed messages of one surface on the other. Each surface shows only its own.
- The first message of a new thread.
