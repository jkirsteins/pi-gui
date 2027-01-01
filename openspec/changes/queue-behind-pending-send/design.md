# Design

## Context

- The window sends to main over IPC. `submitComposer` in main reads the text and the files of the composer after some waits, and hands the message to the driver. Nothing keeps two sends of a thread in order.
- The phone core has a waiting list (`pi-client-core/src/outgoing.rs`). It sends the oldest message of each thread and waits for its answer. Today only messages without a connection use it.
- TASK-473.23 and TASK-473.24 build on this change, in that order.

## Decisions

### 1. The desktop sends to main at once, and main keeps the order

The window calls main for each message at once. Main keeps one chain per thread (`inOrder`). Each send starts when the outcome of the one before is known (`onOutcome`).

Alternative: the window holds the second message in the shared waiting list, like the phone. Rejected:

- Main must keep the order anyway. The phone, and a second window, send to the same thread, and no window sees all of them.
- A message held in the window is lost on a reload or a quit. Main saves it at once in `unsentMessagesBySession`.
- Main knows the thread at Enter. A held message needs its thread, its files and its mode kept in the window.

The rule is host logic, so it is in main and not in the client core. The client parts are in the Rust core (decisions 5 and 6).

### 2. Who waits

- `submitComposer` from the window and `submitPhoneMessage` use the same chain.
- An edit of a queued message skips the chain.
- A shell command and an extension command let the next send start when they run (`onRuns`), not when they end.
- A command that only the window handles, like `/tree`, never reaches main.
- Retry and card answers keep their own path. So the text of a card answer can reach pi before a message that waits in the chain, as today: the turn waits for the answer. TASK-473.23 relies on this.

The driver does not report the start of a shell command today. `sendShellCommand` in `session-supervisor.ts` gets one line: it calls `input.onAccepted`, in the form that `reportAccepted` uses, right after the archived check and before `emitUserBash`. The update that shows the thread as running goes out before that, so the next message is queued and does not start a turn beside the command.

Only `sendComposerSubmit` passes `onAccepted` for a shell command. Today it passes `markTaken`, which was never called for one. From now on a shell command passes its own callback, which calls `onRuns` and notes that the command runs. It does not call `markTaken`. What this means for each reader:

| Reader | What changes |
| --- | --- |
| Cleanup of the saved unsent message (`unsentMessageTaken`) | Nothing. A shell command never has a saved unsent copy: `holdUnsent` and the claim of decision 3 skip it. |
| The answer to the window (`attempt.taken`) | Nothing. It still comes when the command ends. With `markTaken` a command that fails later would count as sent, and the window would not get the error. |
| The answer to the phone | Nothing. The phone cannot send a shell command: `phone-commands.ts` refuses text that starts with `!` or `/`. A phone message that waits behind one goes on when the command starts. |
| Error path, lost process: `interrupted && (taken \|\| shell)` | Nothing. `taken` stays false for a shell command, so `\|\| shell` stays. The comment "A shell command reports no accept" is wrong now. New text: "A shell command reports only its start, which does not set `taken`." |
| Error path, text and files put back | The text still comes back, after what was typed since. The files do not when the command had started: a shell command never takes them, and the next message can have them by then. |
| The driver's busy checks that test `onAccepted` | Nothing. A shell command leaves `sendReadyMessage` before them. A queued shell command has no `onAccepted`. |

### 3. A message that must wait is taken out of the composer at once

When another send is before it, main takes the text and the message's own files out of the composer and puts them in `unsentMessagesBySession`, with `putUnsent` and `saveUnsentBeforeSend`. It is then sent like a Retry (`retry: true`), which leaves the composer alone. When no send is before it, the path of today stays. Taking every message broke 7 tests of `composer-submit-recovery.spec.ts`.

Slash and shell commands stay in the composer's saved draft until they run, because a failed one gives its text back.

### 4. A held send touches only what is its own

- The window passes `attachmentIds`. Main sends and removes only these files. `DesktopSubmitOptions` has this field already.
- Main deletes the saved draft only when it still equals the sent text.
- Main reads the open edit of a queued message when the send arrives, before any wait. It uses that edit only, and only while it is still open. Today it reads the edit after the waits, and so writes the new message over a queued one.

### 5. The window shows the newest send

`submitComposerDraft` and the Enter handler no longer stop while a send is pending. A send starts beside the pending one: an option `beside` of the action tracker. The newest send shows as pending. A failure of any of them shows; a late one shows when the newer one has ended.

`clear_for_submit` in the shared core takes the texts of all pending sends of the thread. `outgoing.pending_texts(thread)` gives them. Without this, a late draft from main brings the first text back after the second send.

### 6. The phone puts a message with files in the waiting list

From protocol version 16, `act` calls `add_waiting` for a message with files. The existing `must_wait` then holds the next messages of that thread behind it, and `pump_waiting` sends them one after the other. Another thread's message with files waits for the running upload, because uploads stay one after the other.

- `allowed()` no longer turns sending off during an upload from version 16. Below 16 nothing changes.
- With a current snapshot a waiting row says "Sending" and keeps Cancel, which the list offers already. Without one it says "Sends when connected".
- Plain text with nothing before it goes out at once, as today. Main keeps its order.
- A refused upload becomes a failed message, because the waiting list does this already.

`ComposerBar.swift` turns the button off for every pending message. It now does so only when there is nothing to send, and never for Stop.

## Shared files and owners

| File | This change (first) | TASK-473.23 | TASK-473.24 |
| --- | --- | --- | --- |
| `pi-remote-core/app.rs` | `allowed()`, the branch in `act`, `pending` and `upload` of the composer | card answers, queue actions | a field in the model; the lines where a phone start is sent and answered |
| `pi-remote-core/uploads.rs` | `sends_for(thread)` | none | state of each attachment, index of the refused one, picture keys |
| `pi-remote-core/waiting.rs` | the "Sending" label of a waiting row | rows of queued messages | `attachments` of waiting and failed rows, where the reason shows |
| `pi-remote-core/view.rs` | none | queue rows | `SentAttachmentView` |
| `pi-remote-core/queue.rs`, `items.rs` | none | queue rows in the transcript | picture keys, file names |
| `pi-client-core/outgoing.rs`, `drafts.rs` | `pending_texts`, the draft guard | overlays for the queue | none |
| `WaitingRow.swift` | none | queue rows | pictures, files and marks in a row |
| `QueuedMessages.swift` | none | only the edit bar stays | none |
| `MessageView.swift` | none | none | file names |
| `ComposerBar.swift` | the send button | a ticked option counts as input | none |
| `app-store-composer.ts` | the order, own files, the draft and edit guards | queue actions, card answers, the put-back after a failed edit or command, except that a started shell command puts no files back (ours) | none |
| `session-supervisor.ts` | the start report of a shell command | none | none |
| `fake_desktop.rs`, `FakeDesktopTests.swift` | "hold for the next" and its test | holds queue actions and card answers | its own case |

TASK-473.24 also modifies our new requirement "The next message can be sent during an upload", so this change must be archived into `openspec/specs` before TASK-473.24 archives. The merge order already gives that. Our changes in `app.rs` do not touch the lines where a phone start is sent and answered.

What the others can build on: on the phone every message with files is in the waiting list from the first view, also while it uploads. On the desktop a message that waits is in `unsentMessagesBySession` with its own files. No scenario here looks at the queued list above the message box.

Both this change and TASK-473.24 change the requirement "A failed upload sends no message and says why". The rule is the same. This change shows the reason on the message. TASK-473.24 then moves it to the refused attachment. Its scenario and its text replace ours.

## Spikes

All ran in a clone outside the worktree. "Today" is the unchanged code with only the block lifted.

| Risk | Today | With this design |
| --- | --- | --- |
| 1. Files | A file added while the first send is held is lost, or goes with the wrong message. | Each message has its own file. A file added later stays. |
| 2. Order | The second message reaches pi first, from the window and from the phone. | First, second (phone), third (window). |
| 3. Mode | Follows from 2: the second message starts the turn, and the first one comes after it. | It is queued as a follow-up. With Cmd+Enter it is queued as a steer. |
| 4. Quit | Not applicable. | The waiting message is in the saved unsent messages. |
| 5. First fails | Not tested alone. Text typed since is at risk as in 7. | The first is kept with its reason, the second goes out, the typed text stays. |
| 6. Thread switch | Main takes the thread from the sender when the call comes in. | In the real app, with another thread open, the second goes to the queue of its own thread. |
| 7. Commands, edits | `/name X` deletes text typed since. The first message is saved over a queued one and its edit closes. | The typed text stays. The queued message and its edit stay. `/tree` opens at once. A running extension command or shell command does not hold the next message, also with the real driver. For a shell command this needs the driver line of decision 2. |

More results:

- Shell command, real app: `!sleep 15`, then "next". Without the driver line "next" was in the queue after 15.3 s, when the command had ended. With it, after 0.5 s, while the command ran.
- Shell command, real driver: `!sleep 3` ends after 3.1 s. Without the line there is no report. With it the report comes after 33 ms, and the thread shows as running by then. The 45 tests of the four driver test files on shell commands, archived sends, the queue and thread messages pass.
- A message sent straight to the driver during a shell command is not refused: it starts a turn beside the command. So the report must come after the thread shows as running, and main then queues the next message.
- A shell command that fails after its start put the image "one" back in the composer, though "second" had it, and dropped the image "later". With the guard of decision 2 only "later" is there.
- `composer-shell-commands.spec.ts` with the driver line: 11 of 16 tests passed. The other 5, and the "next" probe after its result, failed with "did not exit within 120 s" at quit, on a very busy Mac. These 5 were not run on the unchanged code.
- Real app: the second message showed 41 ms after Enter.
- Shared core: after two sends a late draft brought "sent text" back. With decision 5 the composer stays empty.
- Phone core: three messages (picture, file, none) go out in order, in one thread and in two. After a refused first upload there is one failed message, and the other two go out.
- 1402 desktop unit tests pass with the prototype, and the core tests of `pi-client-core` and `pi-client-wasm`.
- Five phone core tests fail because their rule changes. `tasks.md` names them.
- Phone app on the simulator, with a fake desktop that answers the first message only after the next one arrived: with today's button Send is off and "next" never shows. With the new button both messages reach the transcript. A fixed hold of 3 seconds proved nothing on a busy Mac.
- The two tests of `composer-responsive-actions.spec.ts` for picking attachments and for queued actions failed in some runs because the app did not end within 120 s at quit. One of them also failed so on the unchanged code. Both passed with the prototype when the Mac was less busy.

## Review bar

What the checks prove:

- Real driver: it reports the start of a shell command while the command runs. The fake driver of the next line cannot show that.
- Main, with a fake driver: order, mode, own files, the release by an extension or shell command, the saved waiting message, a failed first message, later text and a later edit.
- Real desktop app: two held sends with a picture each, the 150 ms, `/tree`, and a thread switch before the release.
- Shared core: the draft guard. Phone core: order, files, two threads, a refused upload, old desktops, and no leftover bytes.
- iOS simulator: the button works while a message is pending.

What they leave out, as accepted risks:

- No check quits the app while a message waits. The unit check proves that it is saved. `sent-messages` already proves that a saved message comes back as failed.
- The 150 ms are not measured on the phone. The core check looks at the first view after the send.
- No check runs a real phone and a window against the same desktop. The unit check has both senders at main.
- Old phone apps with a new desktop: text sent right after a message with files can still overtake it while main reads the files. The new phone core waits for the answer.
- On the phone, a second tap before the shell gives the random bytes of the first still sends nothing. This is today's rule, and the shell gives them at once.

## Risks / Trade-offs

- When pi never answers the first message, the next ones wait too. They show as "Sending" and are saved.
- Until TASK-473.24 merges, a Retry after a refused upload can be refused for a wrong reason when the pictures before the refused one are large: the desktop still counts them. TASK-473.24 fixes this in `phone-uploads.ts`. Today a waiting message has the same fault.

## Open Questions

None.
