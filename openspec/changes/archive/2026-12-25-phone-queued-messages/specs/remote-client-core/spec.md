## ADDED Requirements

### Requirement: The thread view shows the open thread's queue and its actions

`ThreadView.queue` SHALL follow the open thread's `queue` from snapshots and changes, and clear when another thread opens. Queue actions SHALL be allowed only on a writable thread with no pending command, in the demo or online on a fresh view of a version 12 desktop. Each action SHALL be offered when allowed and the desktop's flag allows it. `SteerQueued` and `RemoveQueued` SHALL send their command only when offered. A refusal SHALL show as the composer error.

#### Scenario: The open thread's queue follows the desktop and its actions are gated

- **WHEN** a version 12 desktop is online, the phone opens thread "T", and the snapshot's queue holds "q1" ("Run the tests", 2 attachments, `can_steer` and `can_edit`) and "q2" ("Fix this line", neither flag)
- **THEN** `ThreadView.queue` holds "q1" and "q2" in order with their texts and attachment counts; "q1" has `can_steer`, `can_edit` and `can_delete`; "q2" has only `can_delete`
- **AND** `SteerQueued` for "q2" sends nothing, `SteerQueued` for "q1" sends `steer_queued` for "q1", and while it waits every item has all three actions false
- **AND** when the desktop refuses with "The queued message is gone.", the composer error is that text, and `RemoveQueued` for "q2" sends `remove_queued` for "q2"
- **AND** a change with a queue of only "q2" leaves only "q2" in the view, and a change with an empty queue empties it
- **AND** the queue is empty after the phone opens another thread
- **AND** on an online version 11 desktop, on a stale view of a version 12 desktop, and on a read-only worker thread, the items show with all three actions false, and `SteerQueued` and `RemoveQueued` send nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core queue the_open_threads_queue_follows_the_desktop_and_its_actions_are_gated`

### Requirement: The phone edits a queued message in its own composer

`EditQueued { message, draft }` SHALL start an edit of an editable item: fill the composer with its text and send nothing. While editing, the composer SHALL offer only Queue, which sends `edit_queued` and ends the edit. `CancelQueuedEdit` SHALL end the edit and fill the composer with `draft`. When the message leaves the queue or another thread opens, the edit SHALL end with no fill. Each fill SHALL get a new `fill.id`.

#### Scenario: Editing a queued message fills the composer, re-queues, cancels, and ends when the message leaves

- **WHEN** a version 12 desktop is online with a running thread "T" whose queue holds "q1" ("Run the tests", `can_edit`) and "q2" ("Fix this line", no `can_edit`), and the user sends `EditQueued` for "q2" with draft "half"
- **THEN** nothing changes and nothing is sent
- **AND** after `EditQueued` for "q1" with draft "half", `composer.editing` is true, `composer.fill` has text "Run the tests", "q1" has `editing` true, every item has `can_edit` false, `can_send` and `can_steer` are false, `can_queue` is true, and nothing was sent
- **AND** `Queue` with text "Run all tests" sends exactly one `edit_queued` for "q1" with text "Run all tests" and no `queue` command, and `composer.editing` is false afterwards
- **AND** after the desktop answers `ok`, `EditQueued` for "q1" with draft "half" and then `CancelQueuedEdit` leave `composer.editing` false and `composer.fill` with text "half" and a higher `id` than before, and send nothing
- **AND** after a new `EditQueued` for "q1", a change whose queue no longer holds "q1" ends the edit, and `composer.fill` is unchanged
- **AND** when a change adds "q3" (`can_edit`) and the user sends `EditQueued` for "q3", opening another thread ends the edit, and `composer.fill` is unchanged
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core queue editing_a_queued_message_fills_the_composer_requeues_cancels_and_ends`
