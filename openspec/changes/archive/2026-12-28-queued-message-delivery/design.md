## Context

A message queued during a turn passes through four places: pi's agent queue, the driver's list (`record.queuedMessages`), main's copy (`sessionState.queuedComposerMessagesBySession`), and the views (window and phone).

Today, when pi starts a queued message:
1. The driver emits `queuedMessageStarted`. Main adds the transcript row, but keeps the message in its queue copy.
2. The driver emits `sessionUpdated`. Main then updates its queue copy.
3. Main sends state and transcript to the window through two separate throttled publishers. The transcript can go first.
4. The phone view reads the queue, then waits for the transcript, then sends both.

So the overlap has three causes: the gap between 1 and 2, the push order in 3 and the read order in 4.

TASK-473.12 already matches a delivered message by id. The older match by text is gone.

## Goals / Non-Goals

Goals:
- Once a message is delivered, no update shows it as queued.
- A late queue change never sends a delivered message again.
- An edit overtaken by the delivery loses no text and no attachment.
- The user can still be heard before the Done card.

Non-Goals:
- Showing a message in the transcript before delivery, "sending" and "failed" marks, Retry (TASK-473.7, TASK-473.23). Nothing here blocks them. The rule is about the state "queued", not about a place, so TASK-473.7 can extend it.
- The merge card. iOS and protocol changes. The only Rust change is decision 6.
- An edit that is open when the user presses Stop. Stop clears the queue as today.

## Decisions

### 1. Main removes the message on `queuedMessageStarted`

In `handleSessionEvent` (`app-store.ts`), add a `case "queuedMessageStarted"`. It removes `event.message.id` from `queuedComposerMessagesBySession` (and deletes the key when the list is empty). This is the same step that adds the transcript row. Then it calls `overtakeEdit` (decision 5).

Rejected: hide the overlap in the renderer, or filter it in the phone projection. Each view would need its own filter, and main's state would stay wrong.

### 2. The window gets the state before the transcript

A state push may wait up to 50 ms while the transcript push goes out. Add `flushDelivered()` to the state push scheduler (`state-push-scheduler.ts`). It sends the pending state now, if the last sent state has a queued message id that the pending state does not have. `window-owner.ts` calls it just before it sends `desktopIpc.selectedTranscriptChanged`. `flush()` in `push-scheduler.ts` becomes `protected`.

The flush happens at most once for each message that leaves the queue. Streaming pushes stay throttled.

### 3. The phone view reads the queue after its waits

In `refresh()` (`remote/phone-view.ts`), replace the `queue` constant with a function that calls `projectQueue(this.host.commands.queuedMessages(open))`. Call it in each `push(...)`. There are two pushes: the one with the transcript and the one after a failed transcript read.

### 4. The driver asks pi's agent what it still holds

`forgetDeliveredQueuedMessages` (`session-supervisor.ts`) compares counts from pi's session list. That list keeps a message until its start event. But pi takes the message out of the agent queue earlier. A queue change between the two gives pi the message again, and the model gets it twice (spike 4).

- Add `packages/pi-sdk-driver/src/compat/pi-agent-queue.ts` with `queuedMessageIds(session): ReadonlySet<string>`. It reads `session.agent.steeringQueue.messages` and `session.agent.followUpQueue.messages` with `messageIdOf`. These fields are private in pi, so this file is the only one that names them. It throws when they are missing, so a pi update fails in the tests and not silently.
- `forgetDeliveredQueuedMessages` keeps a plain message only if its id is in that set. Thread messages and unhandled literal messages keep their rules.
- A message it drops goes to a new list `record.taken` as well as `startedQueuedMessageIds`. `reconcileQueuedMessagesForStartedUserMessage` looks in `record.taken` when `record.queuedMessages` has no match, and removes it there. So `queuedMessageStarted` still fires once. When the run ends, `record.taken` goes back to the queue (see Review fix round 1, finding 1).
- `replaceQueuedMessages` gets the option `editedMessageId?: string`. After the delivered messages are dropped, and before the list changes, it throws `QUEUED_MESSAGE_GONE_ERROR` ("The queued message is gone.") when the driver's list has no such id. Define and export the constant in `packages/session-driver/src/types.ts`. Callers compare the error's message with it, because the error comes from another process.
- `replaceQueuedMessageText` (the phone's edit) and the composer's edit pass `editedMessageId`. `handlePhoneCommand` already turns this error into a `command_result` with `ok` false. Without `editedMessageId` the driver drops the delivered message from the change and answers without an error, so the phone gets `ok`.

### 5. Main ends an overtaken edit

`QueuedComposerEditState` gets `queuedText`, `queuedAttachmentIds` and `overtaken?: true`. A new map `endedComposerEditsBySession` holds the last ended edit of each thread. Add it to `ConversationMutableState` and to the `conversationState` object in `app-store.ts` too.

- When a message starts from an idle thread, it leaves the queue in a snapshot before its start event. So `updateQueuedComposerMessages`, which drops the edit when the message leaves the queue, now moves it to the ended map. The trigger is the start event, not the empty queue.
- `overtakeEdit(sessionRef, messageId)` looks for the edit in the open map, then in the ended map. With no match, or if it is already `overtaken`, it does nothing. Else it closes the edit, saves it as ended with `overtaken: true`, and sets draft and attachments:
  - Draft: `restoreDraft` when the draft equals `queuedText`, both trimmed. Else the draft and `restoreDraft`, joined by a blank line. Empty parts are skipped.
  - Attachments: `restoreAttachments`, then the composer's attachments whose id is not in `queuedAttachmentIds`. They are saved with `persistComposerAttachments`.
  - The draft source is `queued-message-edit`.
- A new edit deletes the thread's ended edit. So does closing or deleting the thread, where `queuedComposerEditsBySession` is deleted.
- The state for a view gets `overtakenQueuedEdit?: { messageId, queuedText, earlierDraft }`, next to `editingQueuedMessageId`, in the three places that set it. `clearedThreadFields` in `state-patches.ts` clears it.

### 6. The window keeps the text main does not have yet

The window saves its draft 350 ms after the last key. When the message is delivered, main can be behind.

This logic is in the shared Rust core (`crates/pi-client-core/src/drafts.rs`), because `apps/desktop/AGENTS.md` forbids new client logic in the window's TypeScript and a higher count in `scripts/client-core-ratchet.json`. `pi-client-wasm` only binds it. The hook passes the state in and runs the effects.

- The hook gives the core `editingQueuedMessageId` and `overtakenQueuedEdit` before the draft of the same state (`draftQueuedEdit`). The core remembers the id of the open edit. It forgets it when the user cancels the edit, when it handled `overtakenQueuedEdit` for that id, and when the user sends.
- The core puts this id on the save and submit effects as `editedMessageId`. The hooks send it through `preload.ts`, `register-desktop-ipc.ts` and `request-validation.ts`.
- When a state has `overtakenQueuedEdit` for that id and a local edit is pending, the core takes the local text before it adopts the host's draft. After that it edits the draft to the local text, a blank line and `earlierDraft`. If the local text equals `queuedText`, both trimmed, it uses `earlierDraft` alone. With no local edit pending, it only adopts the host's draft.
- A save can reach main after the delivery. If the ended edit is `overtaken` and has the same id, main saves the text joined with `restoreDraft`, with the source `persist`. The answer then differs from what the window saved, so the window still sees its edit as pending and merges its own text.

The phone uses the same core crate but not this window draft type, so its draft behaviour does not change.

### 7. A late Enter sends nothing

`submitComposer` gets `editedMessageId`. Two cases:

- The delivery is known in main: the thread's ended edit has this id and is `overtaken`. `submitComposer` checks this first, before slash and shell commands. `sendComposerSubmit` checks it again after each of its waits: before it runs a command, and where it reads `editingState`.
- The delivery is not known in main yet: the driver refuses the queue change with `QUEUED_MESSAGE_GONE_ERROR`. The same applies when main's list has no such message inside `serializeQueueWrite`; throw the same error there and call no driver function.

Both call one function, `keepLateEdit(store, sessionRef, edit, text, attachments)`. It sets the draft and the attachments by the rules of decision 5, with the sent text as the draft. So an unchanged text gives only `restoreDraft` back. It saves the edit as ended with `overtaken: true`, calls `attempt.failed()` and returns the state without an error. When the start event comes later, `overtakeEdit` finds the edit already done.

For an edit sent as a steer, `queueForRunningTurn` adds the optimistic transcript row only after the driver took the change. Else a refused edit would change the text of the delivered row.

### 8. The Done card asks the app's queue

pi's own count misses messages from other threads and shell commands. So the plugin asks the app.

- `decisionPolicyOf` in `app-store.ts` also returns `queued: boolean`: the thread's `queuedComposerMessagesBySession` is not empty. `DecisionPolicy` and the plugin's `Policy` get the field. `askPolicy` reads it as `raw?.queued === true`. Without a host that answers, it is `false`.
- In `set_stage`, check it when `mayShowDoneCard` is true, before the gates. Call `askPolicy` again in the branch that shows the card, before `lead.decide("done", ...)` and before `claimMergeNotice()`. A message can be queued while the gates run.
- The result text is: `A queued message waits for you in this thread. The Done card was not shown and stage stays <stage>. End your turn now. Handle the queued message when it comes, then call set_stage with stage "done" again.` The report of a gate that ran comes before it.

If a user's merge approval already covers Done, no card shows and nothing changes here.

## Spikes

All ran in a clone at `6dec960a1`, with prototypes of decisions 1 to 6 and 8.

1. Overlap, real app and a paired test phone, a held reply, a queued message with an image, 3 runs each.
   - Current code: the overlap was in a push to the window and in a push to the phone, 3 of 3.
   - Decision 1 alone: window 3 of 3, phone 0 of 3.
   - Decisions 1 and 2: window 0 of 3, phone 0 of 3. The transcript had the message once with one image.
2. Phone read order, unit test: a delivery during the transcript wait gave a snapshot with the message in the queue and in the transcript. With decision 3 the queue was not there, and the phone unit tests passed.
3. TASK-299, unit test with a delayed fake driver: remove "a" and queue "b" at the same time, in both orders, left only "b" on the current code. With `serializeQueueWrite` bypassed, "a" came back. So the test can fail.
4. Late queue change, driver test with a `turn_start` hook: on the current code the model got "original" and then "EDITED". With decision 4 it got only "original", and the start event came once.
5. Overtaken edit, real app: the user typed " more", then the reply was released after 0, 200, 330, 345, 360 and 900 ms. Each time the window and main had "queued more", a blank line and "earlier". With no typing they had "earlier". The model got "queued" once. Enter then queued the text as one message.
6. Window core, unit test: a `queued-message-edit` snapshot replaces text that is not saved yet. So the merge in the window (decision 6) is needed.

7. Steer on the phone, real app and a paired test phone, with decisions 1 to 3: before delivery the phone had the steer in its queue and in one transcript row, and the window had only the row. After the delivery, every projection for the phone had an empty queue and one row.
8. Late phone edit, unit test with main's real queue change: with `editedMessageId` passed, the phone got `ok` false with "The queued message is gone.". Without it, the phone got `ok` true, so the check can fail. In the driver test, the same named change was refused, and the added message "extra" did not reach the model.
9. Done card, real app, 3 runs: with a shell command and "one more thing" queued, the first call showed no card. The agent got "one more thing" in its next turn, and the card showed for the second call. In the plugin test, a message queued during the merged gate also held back the lead's own decision.

Decision 7 was read in the code and not prototyped.

## Review bar

The checks prove:
- The recorded pushes to the window and to the phone never hold the message in both lists, in a real app with a scripted model.
- The driver sends a message once, also when a queue change comes between pi taking it and pi announcing it.
- The text and attachments after an overtaken edit, in main and in a real window.
- A late phone edit is refused, from the phone command through main's real queue change to a fake driver. That the real driver refuses it is proven by the driver scenario. No check runs both together.
- The Done card with a queued message and a queued shell command in a real app, and the lead's own Done decision in the plugin's test.

The checks do not prove, and these are accepted risks:
- What is painted on the screen, on the desktop or on a real iPhone. The checks read state and pushes.
- Every timing. The tests use fixed points: held replies, a hook and a held read.
- Text typed in the few milliseconds between a late Enter and main's answer. It can be replaced by the text that comes back.
- Two windows that edit the same queued message.
- `flushDelivered` compares the queued ids on each transcript push, and the timer of the flushed state push still runs. Both are accepted as they are.
- A late Steer or Delete has no own check. Both use the queue change that the driver scenario checks.

## Risks / Trade-offs

- pi's agent queue fields are private. A pi update can rename them. One compat file reads them, and it throws when they are missing.
- A queued shell command runs after the turn and starts no new agent turn. If only a shell command was queued before Done, the agent ends its turn and the user must ask it to go on.
- The check of decision 8 runs before the card. It does not cover a message queued after the answer. What the archive does with such a message is a separate backlog task.

## Known limit

The phone shows a steer that pi did not take yet in two places: in its queue and as a transcript row. The desktop window shows only the row, because its queue lists only follow-ups. This is today's behaviour (spike 7). It does not break the rule of this change, because the steer is not delivered yet. When pi takes it, it leaves the phone's queue. TASK-473.7 owns this limit, because it reworks how a waiting message is shown.

## Review fix round 1

Review of PR #289 at `41c056039`. All five blocking findings and both notes are accepted. The fixes were prototyped together in a clone in the scratch folder: the shared core's tests, all driver tests, all desktop unit tests, the desktop typecheck and `queued-messages.spec.ts` in the real app passed.

### Finding 1: a message pi took is lost when the turn's preparation fails. Accepted, and wider

A part of decision 4 was wrong: "pi's agent does not hold it" was read as "it is delivered". It is delivered only when pi announces it.

The loss does not need a queue change. After the failure the driver looks for the next message to start, does not find this one in pi's agent, and drops it. Measured with a failing `prepareNextTurnWithContext`:

| Before the failure | `jk` | This branch | With the fix |
| --- | --- | --- | --- |
| No queue change | sent once | lost | sent once |
| Change that keeps the message | sent once | lost | sent once |
| Edit of the message | the edit is sent | lost, edit refused | original sent once, edit refused |
| Message removed | not sent | not sent | not sent |
| Stop | not sent | not sent | not sent |

The message goes back to the front of the queue and starts the next turn by itself, as on `jk`.

- `compat/pi-message-id.ts` remembers, for each agent, the ids that reached `agent.steer` and `agent.followUp`. Export `givenToPi(session, id)`. A message that an extension took itself never gets there, so it is still dropped and not sent again.
- `forgetDeliveredQueuedMessages` also keeps a message when no run is active (`!record.runAwaitingSettle`) and it was given to pi.
- (Replaced in round 2.) An entry of `record.taken` is `{ message, removed }`. `removed` is true when the queue change that found the message taken does not hold it: the user deleted it. Only messages given to pi go to `taken`.
- (Replaced in round 2.) At `agent_settled`, a new function `returnUnannounced(record)` puts the entries that are not removed at the front of `record.queuedMessages`, deletes their ids from `startedQueuedMessageIds` and empties `taken`.
- `takeUnstartedThreadMessages`, which empties the queue for Stop, empties `taken` too.

Accepted: if another message was queued in the same moment, pi can send that one first. Nothing is lost or sent twice. After a refused edit the original is sent, and the changed text stays in the composer.

### Finding 2 and the cancel note: the window's edit id. Accepted

- Finding 2: the id is put on a save when the save is sent, and by then the thread has changed. Put it on the `Write` in `write()`, when the text is typed. `save()` no longer sets it. `follow_queued_edit` no longer clears `edited` on a thread change: the thread filters in `write()` and `take_sending_edit()` already keep it from other threads.
- Cancel: `follow_queued_edit` cannot forget the id when the state has no edit, because a message that starts from an idle thread leaves the queue just before its start event. A cancel is different: main also pushes a new draft with the source `queued-message-edit`. So the core keeps `host_edits` (the last state has an open edit), and `host_snapshot` forgets the edit when such a push arrives without one.

### Finding 3: a late Enter runs `/name`. Accepted

`sendComposerSubmit` gets one local function that hands a late edit back. It is called after `ensureSessionReady`, before any command, and again at the present place.

### Finding 4: a queued shell command starts without a start event. Accepted

One trigger stays: `queuedMessageStarted`. `sendShellCommand` emits it for `record.startingQueuedMessage`, before its first `sessionUpdated`. In `app-store-timeline.ts` the event adds no user message when `isShellMessage(event.message)`, because the command has its own item.

Other ways out of the queue were checked. Messages and thread messages have the event. Remove restores the drafts itself. Two do not start anything:
- Stop. The edit went to the ended map, so the next Enter was taken for a late one and not sent. This is a new bug of this branch. `cancelCurrentRun` in `app-store-composer.ts` deletes the thread's ended edit, so Enter sends the text, as today.
- An extension that takes the message itself when it is queued. An edit of it closes without the earlier draft, as today. Accepted, because it is rare and nothing was delivered.

### Finding 5: two rules for "unchanged". Accepted

One rule in main and in the core: compare the trimmed texts. pi-gui trims a message before it queues it, so spaces at the ends are no change of the message. With the exact rule, one extra space would put the whole delivered text back in the composer, ready to be sent twice.

### Note: three Rust tests that could not fail. Accepted

Each corrected test was run with its code removed, and failed:
- `unchanged_text_gives_back_the_earlier_draft_alone`: the unsaved text is "queued" with spaces around it.
- `with_nothing_unsaved_the_host_draft_is_taken`: the host pushes a draft from another window, and that draft stands.
- `another_thread_forgets_the_edit` becomes `a_thread_switch_saves_the_edit_and_the_next_thread_has_none`. The code it named is gone, so it now fails without the id on the save, and without either thread filter.

### Contract

- `message-ids`: one new sentence in the requirement, and the new scenario "A message pi took but did not start is sent once".
- `composer-send`: the requirement names shell commands, spaces at the ends, and commands in a late Enter. Its first scenario gets three more cases. The command that verifies it is the same.

## Review fix round 2

Review of PR #289 at `d0bb27f39`. All three blocking findings are accepted. Each was reproduced and the fixes were prototyped together in a clone in the scratch folder. No requirement or scenario changes.

### Findings 2 and 3: one rule for a message pi took. Accepted

This replaces the `removed` flag, `returnUnannounced` and the `wanted` parameter of round 1.

**Rule: a message pi took stays in `record.queuedMessages` until pi announces it or a successful queue change leaves it out.** The queue itself says if the message is still wanted. A refused change does not change the queue, so it changes nothing.

- `record.taken` is a plain list of messages: "pi has it, do not hand it over again". It never says if the message is wanted.
- `forgetDeliveredQueuedMessages` adds a message given to pi to `taken` and keeps it in the queue. It no longer puts its id in `startedQueuedMessageIds`. A message that an extension took is still dropped.
- `replaceQueuedMessages` skips taken messages when it hands the queue to pi. A taken message keeps its original text; only its mode can change. A named edit of it is refused with `QUEUED_MESSAGE_GONE_ERROR`.
- At `agent_settled`, `taken` is emptied. What is still in the queue is then a plain queued message and starts by itself.
- The start event removes the message from both lists. Stop empties both, as now.

**How the driver tells a removal from an old copy.** The driver's list now keeps the message, so main's copy, which follows the driver's events, keeps it too. Main runs its queue writes one at a time. So a write without the id is a removal. Before, the first write made the message vanish from main's copy, and the next write looked like a removal.

The message leaves the queue on its start event, so it is not in the queue and the transcript at once.

One queue change or more between "pi took A" and its announcement:

| Order | Preparation fails | Preparation succeeds |
| --- | --- | --- |
| None, or keep | A sent once | A sent once |
| Remove | A not sent | A sent once: too late to remove, as on `jk` |
| Keep, then remove | A not sent | A sent once: too late |
| Refused keep, or refused remove | A sent once | A sent once |
| Remove, then refused change | A not sent | A sent once: too late |
| Edit (refused) | original sent once, edit stays in the composer | the same |
| Change to steer | A sent once | A sent once |
| Add or send B | B, then A, each once | A, then B, each once |
| Stop | A not sent | A at most once: pi may have started it |

### Finding 1: a check that yields. Accepted, and wider

The check for a late edit is now a plain function, and only the hand-back is awaited. So nothing runs between a check that finds nothing and the command.

A second fault was next to it. A delivery that lands **while** the command runs brings the earlier draft back, and the end of the command then clears it. The delivery was moved over 31 steps around the check: the built code was wrong at 8 of them, the prototype at none.

- `sendComposerSubmit`: `lateEdit()` reads, `handBack(edit)` acts. Both present places use them.
- `runComposerCommand` gets `editedMessageId`. `finishComposerCommand` sets the draft from before the edit, instead of an empty one, when the edit was overtaken.
- If the command fails and the edit was overtaken meanwhile, `keepLateEdit` keeps the typed command and the earlier draft.

The reviewer's repro still ends with a rename after the fix, and this is correct. It counts steps, and with the extra step gone its delivery lands after the command started. The result is then the new title and the draft "earlier". The new test accepts both orders and checks the draft in each.

### The other checks of this change

| Check | Result |
| --- | --- |
| Late edit after the waits, before the send | Fixed with finding 1 |
| Named edit in the driver | Runs in one queue step, with no wait before the change |
| Edit in `queueForRunningTurn` | The driver checks again and refuses |
| Stop | Forgot an edit that was already overtaken, so a late Enter was sent as a new message. `cancelCurrentRun` now keeps an overtaken edit |
| Done card | Asks again after the gates. A message queued after that waits behind the card: accepted, as before |
| Phone queue | Read after the waits, in the same step as the push |

### Open

If a send fails for another reason in the same moment as the delivery (for example, the edit is an extension command, which pi refuses), the typed text stays but the earlier draft is lost. This needs both within milliseconds. It is not fixed, because it needs another way to track an accepted edit. TASK-473.23 owns this case, because it rebuilds queue edits in the shared core.

### What was checked

- Reviewer's driver repros: 2 of 5 fail on the built code, all 5 pass on the prototype.
- Orders of ten kinds of queue change (keep, remove, add, remove another, refused keep, refused remove, edit, steer, send, Stop), with preparation failing and succeeding: every order of up to two changes (202 runs) and a sample of the orders of three (324 runs). None lost, doubled or sent a removed message against the table, or showed one in the queue after its start.
- All 367 driver tests, the desktop typecheck, and lint on the changed files' folders.
- All desktop unit tests ran on an earlier version of the prototype. Two existing tests failed: `message-ids` found a mistake in the prototype, now fixed, and `phone-uploads` passes when run again. After the last edits only the six nearest spec files ran, and all passed.
- Real app: `queued-messages.spec.ts` and the image scenario of `remote-api.spec.ts`. Two queue edit tests hit their 60 s limit on the busy machine; one of them did on the built code too. With a longer limit both pass.
- Not run on the prototype: the Done card scenarios and the other core specs. Task 8.6 runs them.
