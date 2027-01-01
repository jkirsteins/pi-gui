# Design

## Context

- **Queue.** Main owns the queue. The window draws it as a list above the message box, and the phone as rows at its message box. `Outgoing` in `pi-client-core` shows a sent message as "Sending" and hides it once the host's transcript or queue has its id.
- **Steer.** Main adds a steered message to the transcript early and takes it out of the window's queue. The window's queue holds only follow-ups.
- **Cards.** `answerCardAs` in `app-store-composer.ts` is the one path for answers from the window, the sidebar and the phone. `CardClaims` lets only the first answer act.
- **Why the phone blocked.** The desktop answers a typed card answer only when the whole turn ends, because `deliverCardText` waits for the prompt. The phone core counts every unanswered command of the thread as pending, so the next card cannot be answered.

## Goals / Non-Goals

Goals: the outcomes in the proposal. Non-goals: its list "Not in this change".

## Decisions

### 1. Queued messages are rows after the transcript, in one order

`Outgoing::rows` in `pi-client-core` gets the host's queue and gives all rows that follow the transcript: queued messages in queue order, then failed ones, then those sending or waiting. A queued row has `Queued` or `Steering` as its state, and the actions that the host allows.

One rule keeps a message in view exactly once. The core shows, for each id, the first of these that it has: the transcript entry, the queued row, the started row, the sending row.

- The queued row keeps the key of the sending row (the message id), so the element stays.
- In the window, the row keeps the test id `queued-composer-message`. Specs and tests that look for this row stay true. The list `queued-composer-messages` goes away.
- Queued shell commands are rows too, with the actions of today.

### 2. No moment without the message when pi takes it

State and transcript reach the window in two pushes, and the driver empties its queue before it tells main that the message started. Three parts close this gap. Spike 3 needed all of them.

- **Driver** (`session-supervisor.ts`): a new `record.unannounced` holds a started and saved message until `queuedMessageStarted` was delivered. The queue of a snapshot is the starting message, `unannounced`, `taken` and the queue, with each id once.
- **Main**: the state carries `startedQueuedMessages` of a thread from `queuedMessageStarted` until the published transcript has the id. Only a message that gets a user row goes in this list. A queued shell command and a thread message do not: no transcript entry ever has their id, so their row would never go away. The end of the run empties the list. The core draws a message of this list as a row with no mark.
- **Steer**: main no longer adds a steered message to the transcript early (`showSteer`, and the append in `steerQueuedComposerMessage`). The window's queue also holds steers. So a steered message takes the same way as a follow-up. Thread messages stay out of the queue.

The phone gets queue and transcript in one message, so it needs no started list.

Alternative: one push for state and transcript. Rejected. It changes the push path of the whole app for one case.

### 3. Queue changes are an overlay in the core

New file `crates/pi-client-core/src/queue_changes.rs`, built on `PendingValues`: at most one open change per message, one of `Steer`, `Edit { text, attachments }` and `Delete`. The core draws the queue with these changes on top.

- A change ends when the host refuses it, or when it accepted it and a later queue shows the result. So an old push cannot bring the earlier row back.
- A refusal drops the change and puts the error on the row. When the row is gone, because pi took the message, the error shows under the message box.
- The window still makes each call to main inside the `run` of an action, with the keys of today. This keeps "runs once while pending" and the source check in `action-feedback`.
- **Edit** in the window fills the message box from the queued row at the click. It no longer waits for main. Text typed before main answers stays. `DraftSync` already tells main's echo from newer text by its nonce.
- **The draft from before an edit** moves to the core for both surfaces. When the edit is sent, the message box shows that draft again. Today a sent edit drops it. When the edit fails, the message box shows the edited text, a blank line and that draft.

On the phone, Edit changes only the text. The attachments stay with the message on the desktop, also when the edit fails or is cancelled. The phone knows only their count, and `edit_queued` carries only text. The same Edit on the phone is its own subtask of TASK-473, after TASK-473.24.

On the phone, `can_change_queue()` no longer looks at other commands. Only an open change of the same message blocks its actions.

### 4. Main puts a failed edit or command above newer input

Main does the same for the saved draft. The put-back in `sendComposerSubmit` joins text and attachments with one function: the returned text, a blank line, the draft of now. Attachments are the returned ones and then those of now, each id once. For an edit, the draft of now is the one from before the edit, with what was typed since. This replaces the code that overwrites the attachments.

Main keeps `restoreDraft` and `restoreAttachments` of an edit until the queue took it or refused it. A refused edit ends after its put-back, as on the phone: the message box holds the joined text as a normal draft, and the queued row is as before with the error. If the edit stayed open, a second Enter would put the earlier draft into the queued message and also leave it in the message box. This is the "different way to track an accepted edit" that the note from TASK-349 asks for.

### 5. Attachments show at once

- **Remove**: the core hides the attachment at the click, with the list that already hides the files of a send. A failure shows it again at its place.
- **Add by drop or paste**: the window already makes the ids. It gives the core the id, and draws the file itself until main's list has the id or refuses it. Send waits for a file that main does not have yet, as today.
- **Add with the file dialog**: shows when the dialog returns. The path is known only then.
- **Phone**: the composer's files are in the phone core, so they show at once already.

### 6. Card answers are pending in the core

New file `crates/pi-client-core/src/card_answers.rs`. An entry has the answer id, the card, the card's thread, the thread whose message box it came from, the option, the text, the attachment ids, and the state `Waiting` or `Sending`.

| Event | What happens |
| --- | --- |
| The user sends | The entry is made, the message box empties and the card is hidden. A row shows the option and the text as "Sending". |
| The next card comes | It shows, because only cards with an entry are hidden. |
| The host confirms | The entry goes. The host's row with the answer id takes the place of the text. An option alone shows in the card's record. |
| It fails and the card is open in the open thread | The entry goes. The card shows with the option ticked, and the text goes above what is in the message box. |
| It fails in any other case | The text becomes a failed message with Retry and Edit. Retry sends it as a normal message with the same id. For a card of another thread, the text goes back into the message box. |

An answer without text that fails on a closed card leaves only the error.

On the desktop, main keeps the files. So main makes the failed message with `putUnsent`, as for a sent message, and the core hides its own row when main's list has the id. Annotations go back to the message box like the text.

Dismiss, Cancel and the sidebar's quick answers keep today's behaviour. They have no text to lose.

### 7. Main answers when the thread has taken the answer

All in `answerCardAs` and `answerCardFromPhone`:

- **Confirm early.** `deliverCardText` ends with `onOutcome`, like `submitPhoneMessage`. It does not wait for the turn.
- **Say when the text was refused.** When the card closed and the thread then refused the text, the answer returns `ok: false` with the error. Today it returns `ok: true`.
- **One result per answer id.** The id of a card answer is the message id of its text. Main keeps the running or ended result of each phone answer by thread and id, with the limit of `SentMessages`. A repeat gets that result. The id is free again only when the answer failed and the card is still open. After a restart of the app, a repeat whose text is in the session file gets `ok: true`.
- **Show before confirm.** `phone-view.ts` sends the due update before the result of `answer`, `dismiss` and the queue actions, as it does for sends. Without this the phone would show the old card or row for a moment.

`CardClaims` stays as it is. The first answer wins, and a repeat with the same id is the same answer and not a later one. The order of text and answer in a running and in an idle thread stays too.

**The `replied` mark.** Every answer, also one that waited for a reconnect, goes through `answerCardAs`, and no new path closes a card. So `replied: true` stays on a text reply, and the mark that `answer-before-any-card` adds to an option with text is kept as well.

### 8. A card answer on the phone waits and goes again

`waiting.rs` decides when a card answer goes, as it does for messages:

- With no current snapshot, the answer waits and shows "Sends when connected".
- After the snapshot it goes out, before the waiting messages of its thread. These go after the desktop's answer to it.
- The phone does not check first if the card is still open. The desktop knows this for every thread, and the phone only for the open one. A closed card answers with "This card is already closed." or with the winner.
- When the connection ends before the answer's result, the entry waits again with the same id. From protocol version 20 the desktop knows a repeat. Below it, the entry fails with "Not confirmed: the connection was lost."

`command_pending` no longer counts card answers and queue actions. `shown_card` takes the first card without an entry.

A waiting answer has no Cancel. The waiting answer is only in memory. A failed message that comes from it is saved like every failed message.

**Protocol version 20** (`ANSWER_ID_SINCE_VERSION`): from it, the command id of `answer` has the form of a message id, and a repeat is safe. The JSON does not change. The phone needs the version to know that a repeat is safe. `QueuedMessage` gets an optional `steering`, which needs no version.

Alternative: a new `message_id` field on `answer`. Rejected. For sends the command id is the message id already, and a second id says the same twice.

### 9. The screens

- **Window**: `timeline-item.tsx` draws the queued row as the user's bubble with its mark and its actions, and `queued-composer-messages.tsx` keeps only the edit bar.
- **Phone**: `WaitingRow.swift` draws all rows after the transcript. `QueuedMessages.swift` keeps only the edit bar.
- The error of a queue action shows under its row, in the style of a failed message.

## Shared files and owners

Build and merge order: TASK-473.6, this change, TASK-473.24. Read on 2027-01-01 at 08:01: `queue-behind-pending-send` (design of 07:11, tasks and iOS spec of 08:00), `sent-attachments-at-once` (05:33) and `answer-before-any-card` (07:21).

| File | TASK-473.6 | This change | TASK-473.24 |
| --- | --- | --- | --- |
| `pi-client-core/outgoing.rs` | `pending_texts` | queued, steering and started rows, and the order of all rows | none |
| `pi-client-core/drafts.rs` | the late draft guard for all pending sends | the draft from before an edit | none |
| `pi-client-core/queue_changes.rs`, `card_answers.rs` | none | new | none |
| `pi-remote-core/app.rs` | `allowed()`, the branch for files in `act`, `pending` of the composer for sends | `command_pending`, `shown_card`, `answer` | none |
| `pi-remote-core/waiting.rs` | the "Sending" label, files in the waiting list | when a card answer goes | attachments of waiting and failed rows |
| `pi-remote-core/uploads.rs` | `sends_for` | none | all else |
| `pi-remote-core/queue.rs`, `items.rs` | none | queue changes, place of the rows | picture keys, file names |
| `pi-remote-core/view.rs` | none | row states, `steering`, errors on rows | `SentAttachmentView` |
| `WaitingRow.swift` | none | the queued row and its actions | pictures and marks in the row |
| `QueuedMessages.swift` | none | only the edit bar stays | none |
| `MessageView.swift` | none | none | pictures and file names |
| `ComposerBar.swift` | the send button | a ticked option counts as input while a message is pending | none |
| `fake_desktop.rs`, `FakeDesktopTests.swift` | holds a send until the next message | holds queue actions and card answers until the next command | its own case |
| `app-store-composer.ts` | the chain per thread, own files, the draft and edit guards | card answers, queue changes, the put-back after a failure | none |
| `phone-view.ts` | none | the update before the result | pictures of a starting thread |
| `timeline-item.tsx` | none | the queued row | moves the attachment list to its own file |

**We build on TASK-473.6:** the order of sends of one thread in main, the waiting list that holds messages with files, and its edit guard ("main reads the open edit when the send arrives"). It says that card answers and edits keep their own path. This change gives them their rules. We do not change its chain. So the text of a card answer can reach pi before a message that main got earlier and that still waits in the chain. This is the rule of today: an answer goes to the front of the queue, because the turn waits for it.

**TASK-473.24 can build on:** one row type for queued, sending, waiting and failed messages, in one view on the phone. Its `SentAttachmentView` then needs one place. Its rule that a picture keeps its key from the queue to the transcript fits Decision 1. Until it merges, a queued row on the phone shows the count of attachments, as today.

**`answer-before-any-card`** (not in the epic) changes `answerCardAs` too. Its Decision 1 finds an open reply from the saved card outcome: `replied`, or `picked` with its new mark `typed`. It sends `replied: true` also with an option that has text, and never with an option alone. This change does not build that mark. It must not drop it in a merge. Our tests must not expect that an agent shows a second card before it answers a typed reply. `phone-commands.spec.ts` uses a fake driver and a card that the test opens, so it works with and without that rule.

**Where the merge of TASK-473.6 needs care**, when the merge queue asks for it:

- `sendComposerSubmit`: its edit guard and our put-back touch the same lines. Keep both. An edit keeps its earlier draft until the queue took or refused it, and only the edit that was open at the send ends.
- The put-back of a shell command: TASK-473.6 lets the next message go out while the command runs. A command that fails after its start gives back its text and no files, because the next message can have them by then. No file is lost: a shell command never takes files out of the message box. Our put-back must keep this rule.
- `showSteer`: we remove it. A conflict there must not bring the early transcript row back, or a steered message shows twice.
- `app.rs`: `pending` of the composer. Sends follow its rule. Card answers and queue actions do not count.
- `waiting.rs`: a card answer goes before the waiting messages of its thread, also before a message with files.
- `use-session-composer.tsx`: it removes the early return while a send is pending. We remove the one while a card answer is pending.

## Spikes

All ran in a clone outside the worktree, on `d50882388`. The Mac was very busy (load up to about 1000), so times are not exact.

| Question | Result |
| --- | --- |
| 1. Can a typed card answer be confirmed before the turn ends? | Yes, with `onOutcome`, from the phone and the window. A second card of the same turn was then answered too. |
| 2. What does the phone get when the thread refuses the text after the card closed? | Today `ok: true`, and the text is gone. With Decision 7: `ok: false`, "no model". |
| 3. Does a repeated answer act twice? | No, but today it looks like a lost race: "Answered on the phone: Postgres". |
| 4. Does one result per id fix this? | Yes. Two at once and a third got `ok: true`, with one delivery. Another id lost with the winner's name. A refused answer on a closed card gave the same error again. On an open card the repeat was tried again and worked. |
| 5. Is there a moment without the message when pi takes it? | Yes. With the transcript published first, some runs still had up to 139 ms with the message in neither list. `taken` in the snapshot did not fix it either. |
| 6. Do the three parts of Decision 2 fix it? | In all logged runs, after a turn end and after a Steer click, some list named the message in every render. In one render it was only the started list, so the core must draw that one too. The spike did not draw it, and had a gap of about 4 ms there. |
| 7. Does a steer without the early transcript row work? | Yes, 8 of 8 runs. It takes the same way as a follow-up. |
| 8. Do other tests break? | Of 12 core tests, 7 passed. Two assert the rule that changes: a steer is now in the window's queue (task 6.2). In three the app did not end within 120 s at quit, or the test ran out of time. Of these, one passed when run alone. One failed again, then passed 5 of 5, and it also failed 1 of 3 on the unchanged code. The third (a phone start) was not run again. Of the unit tests, 1400 passed and 1 failed: the spike gave a started shell command a user row. Decision 2 now excludes it. |

## Review bar

What the checks prove:

- Shared core, on both surfaces: what each view shows after every step of a queue change and of a card answer, when it is accepted and when it is refused.
- Phone core: a card answer waits, goes once, goes again with the same id, and keeps its text.
- Desktop, with a fake driver: when a card answer is confirmed, what a repeat gets, and that a failed edit or command keeps every text and image.
- Real desktop app: a queued message is in the document in every frame from Enter until pi has it. The 150 ms for queue, attachment and card actions hold with main held.
- iOS simulator with the fake desktop: the rows and actions draw, and change before the desktop answers.

What they leave out, as accepted risks:

- The 150 ms are not measured on the phone. The core tests look at the first view after the tap.
- No check looks at every frame on the phone. The core tests prove that each view has the message once.
- No check runs a real phone against a real desktop over a bad network.
- Look, layout, animation, and light and dark mode are checked by eye, with pictures in the pull request.
- Text that an extension takes as a note with the option is not in the session file as a message. When the app restarts and the connection is lost in the same seconds, the phone shows such an answer as failed although it arrived.

## Risks / Trade-offs

- An old desktop cannot tell a repeat. The phone then says "Not confirmed" and the user decides.
- A long queue now takes space in the transcript and not above the message box. The queue order and the end of the transcript are in view after a send, as today.
- The version number 20 can collide with other open work. The one that merges later takes the next number.

## Size

About 1500 lines of code added and 450 removed: core 400, wasm 150, phone core 250, protocol 30, driver and main 250, window 250, iOS 170. Tests: about 900 lines.

The change has more than 12 scenarios. 31 are in the delta specs, and 11 of them are new. The others are scenarios of today whose text or requirement changes. It could be two changes: queued messages, and card answers. We keep one, because both use the same rows after the transcript, the same put-back of text and the same pending rule on the phone, and the user wants both on both surfaces together. A split would touch the same functions twice, next to TASK-473.6 and TASK-473.24.

## Open Questions

None.
