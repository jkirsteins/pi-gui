## MODIFIED Requirements

### Requirement: The user answers or dismisses the open card

With a card shown, Send SHALL send an `answer` to the card's own thread with the ticked option and the text that is not blank, and Dismiss SHALL send a `dismiss`. Steer and Queue SHALL be off. A tick SHALL select one option or clear it. The card shown SHALL be the thread's first card that has no answer on its way. Only a pending dismiss of the shown card SHALL stop its card events. A stale view SHALL take no dismiss. A refusal SHALL show the desktop's error, which stays after the card closes.

#### Scenario: The card answers with an option, text or both, dismisses, and shows a lost race

- **WHEN** the open thread runs and shows a card of another thread
- **THEN** the composer allows Send and Stop but not Steer or Queue, and a second tick on an option clears it
- **WHEN** the user ticks an option and sends text
- **THEN** that other thread gets one `answer` with the card, the option and the text
- **WHEN** a next card comes, and the user sends only blanks and then only an option
- **THEN** the blanks send nothing, and the option goes out as an `answer` with no text
- **WHEN** the user dismisses a further card, and the desktop refuses it because the card was answered on the desktop
- **THEN** the core sent one `dismiss`, and the composer shows the desktop's error, also after the card closed

### Requirement: The thread view shows the open thread's queue and its actions

`ThreadView.queue` SHALL follow the open thread's `queue` and clear when another thread opens. The app SHALL draw it at the end of the transcript, as `sent-messages` says. Queue actions SHALL be allowed only on a writable thread, online on a fresh view of a version 12 desktop, and for a message with no change on its way. Each action SHALL be offered when allowed and the desktop's flag allows it. Only an offered action SHALL send its command. A refusal SHALL show on its message.

#### Scenario: The open thread's queue follows the desktop and its actions are gated

- **WHEN** a version 12 desktop is online, the phone opens thread "T", and the snapshot's queue holds "q1" ("Run the tests", 2 attachments, `can_steer` and `can_edit`) and "q2" ("Fix this line", neither flag)
- **THEN** `ThreadView.queue` holds "q1" and "q2" in order with their texts and attachment counts; "q1" has `can_steer`, `can_edit` and `can_delete`; "q2" has only `can_delete`
- **AND** `SteerQueued` for "q2" sends nothing, `SteerQueued` for "q1" sends `steer_queued` for "q1", and while it waits "q1" is marked as steering and has all three actions false
- **AND** when the desktop refuses with "The queued message is gone.", "q1" shows that text and is not marked as steering, and `RemoveQueued` for "q2" sends `remove_queued` for "q2"
- **AND** a change with a queue of only "q2" leaves only "q2" in the view, and a change with an empty queue empties it
- **AND** the queue is empty after the phone opens another thread
- **AND** on an online version 11 desktop, on a stale view of a version 12 desktop, and on a read-only worker thread, the items show with all three actions false, and `SteerQueued` and `RemoveQueued` send nothing

### Requirement: The phone edits a queued message in its own composer

`EditQueued { message, draft }` SHALL fill the composer with an editable item's text and send nothing. Its attachments SHALL stay with it. While editing, only Queue SHALL be offered, which sends `edit_queued`, ends the edit and fills in `draft`. If refused, the new text SHALL come back above the composer's text. `CancelQueuedEdit` SHALL end the edit with `draft` too. If the message leaves the queue or another thread opens, the edit SHALL end with no fill. Each fill SHALL get a new `fill.id`.

#### Scenario: Editing a queued message fills the composer, re-queues, cancels, and ends when the message leaves

- **WHEN** a version 12 desktop is online with a running thread "T" whose queue holds "q1" ("Run the tests", `can_edit`) and "q2" ("Fix this line", no `can_edit`), and the user sends `EditQueued` for "q2" with draft "half"
- **THEN** nothing changes and nothing is sent
- **AND** after `EditQueued` for "q1" with draft "half", `composer.editing` is true, `composer.fill` has text "Run the tests", "q1" has `editing` true, every item has `can_edit` false, `can_send` and `can_steer` are false, `can_queue` is true, and nothing was sent
- **AND** `Queue` with text "Run all tests" sends exactly one `edit_queued` for "q1" with text "Run all tests" and no `queue` command, `composer.editing` is false afterwards, and `composer.fill` has text "half"
- **AND** after the desktop answers `ok`, `EditQueued` for "q1" with draft "half" and then `CancelQueuedEdit` leave `composer.editing` false and `composer.fill` with text "half" and a higher `id` than before, and send nothing
- **AND** after a new `EditQueued` for "q1", a change whose queue no longer holds "q1" ends the edit, and `composer.fill` is unchanged
- **AND** when a change adds "q3" (`can_edit`) and the user sends `EditQueued` for "q3", opening another thread ends the edit, and `composer.fill` is unchanged

### Requirement: While the desktop is unreachable the last view stays visible and stale, and the user can type and send

Without a snapshot of the current session, the view SHALL keep the last thread list and transcript, marked stale, and SHALL allow no composer action except send. Send SHALL need an open thread that is not read-only or that shows a card; with a card shown it SHALL answer the card, and the answer SHALL wait. Other commands and paging SHALL send nothing. A stop, dismiss or queue change without a result when the session ends SHALL stop being pending and show that it was not confirmed.

#### Scenario: The view stays visible and stale until the next snapshot, and only send is allowed

- **WHEN** a paired core shows thread T open with its transcript and has a stop waiting for its result, and then in two runs (a) the relay reports the desktop offline, (b) the socket closes
- **THEN** in both runs the view still shows the same thread list and transcript, is stale, and the composer allows send but not steer, queue, stop or attach
- **AND** steer, queue, stop and asking for older entries send no frame and add no waiting message, and the waiting stop is no longer pending and shows "Not confirmed: the connection was lost."
- **AND** after the next accepted handshake and snapshot the view is not stale and the composer actions are enabled again
- **WHEN**, separately, instead of the stop, (c) a dismiss of a card or (d) the removal of a queued message waits for its result, and the socket closes
- **THEN** it is no longer pending, T's composer shows "Not confirmed: the connection was lost.", and a dismiss, a queue change and a model change made now send no frame
- **WHEN**, separately, T is read-only in the last snapshot, the socket closes, and the user sends "text"
- **THEN** the composer does not allow send, nothing waits, and no command goes out after the next snapshot

### Requirement: A waiting message never answers a card

A waiting message SHALL fail when its open thread shows a card without an answer, its other thread's row needs the user, its thread is not listed 5 seconds after the snapshot, or the desktop refuses it. The core SHALL never send to an unlisted thread. The reason SHALL be as in the scenario, or "Not confirmed: the connection was lost." when the core stops a message the desktop may have. Each SHALL become a failed message of its thread, with no limit on their number.

#### Scenario: A waiting message is kept with its reason when the thread cannot take it

- **WHEN** a paired core has "one" waiting in the open thread T, "two" in U and "three" in V, reconnects, and the snapshot has an open card in T, marks U as needing the user and lists V
- **THEN** the desktop gets no command for T or U, T shows "one" as a failed message with the reason "Not sent: the thread has an open question.", and the card is still open
- **WHEN** the desktop answers `ok` false with "This thread is read-only." to "three", and the user opens U and then V
- **THEN** U shows "two" as failed with the open question reason, V shows "three" as failed with "This thread is read-only.", both composers are empty, and no thread lists a waiting message
- **WHEN**, separately, the snapshot does not list T
- **THEN** when the desktop lists T 2 seconds after the snapshot, `send` "one" goes out then, once
- **AND** when it lists T only 6 seconds after the snapshot, no command goes out at any time, and T shows "one" as failed with the reason "Not sent: the desktop does not list the thread."
- **WHEN**, separately, "one" in T was sent on a version 16 session and not answered, and the next snapshot has an open card in T
- **THEN** no command goes out, and T shows "one" as failed with the reason "Not confirmed: the connection was lost."
- **WHEN**, separately, 51 messages wait in T, the user opens U, and the next snapshot marks T as needing the user
- **THEN** no command goes out, and opening T shows all 51 as failed messages

## ADDED Requirements

### Requirement: A card answer waits for the connection and goes out once

A card answer given without a snapshot of the current session SHALL wait and show as "Sends when connected". After the snapshot it SHALL go out once, before the waiting messages of its thread. When the card is closed by then, the answer SHALL change nothing and fail. When a session of version 20 or later ends before its result, the answer SHALL wait again and keep its id. With an older desktop it SHALL fail with "Not confirmed: the connection was lost." and SHALL NOT go out again.

#### Scenario: A card answer waits for the reconnect and never acts twice

- **WHEN** the connection is lost with a card shown, and the user answers it and then sends a message
- **THEN** the card closes, both show as waiting, and no frame goes out
- **WHEN** the phone reconnects and the card is still open
- **THEN** the desktop gets the answer once, and then the message
- **WHEN**, separately, the card was closed before the reconnect
- **THEN** the thread gets neither the option nor the text, and the phone shows the text as a failed message that says why
- **WHEN**, separately, the connection is lost after an answer went out and before its result
- **THEN** after the reconnect a version 20 desktop gets the answer again with the same id, and a version 19 desktop gets no second answer and the card or the text comes back with "Not confirmed: the connection was lost."
