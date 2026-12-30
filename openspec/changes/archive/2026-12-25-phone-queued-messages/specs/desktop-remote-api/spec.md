## ADDED Requirements

### Requirement: The phone gets the open thread's queue

The phone view SHALL send the open thread's store queue in the snapshot and in a change each time it changes, at most 8 messages. Each item SHALL carry the desktop queue's preview, cut to 2048 bytes, and its attachment count. `can_steer` SHALL follow the desktop's Steer button. `can_edit` SHALL be true only for a follow-up that is not annotated, does not start with `/` or `!`, and has at most 2048 bytes.

#### Scenario: Queued messages project with the desktop's preview, flags and caps

- **WHEN** the test projects a queue of a follow-up "Run the tests" with 2 attachments, a steer-mode "Use X", a shell command "!ls", an annotated prompt, a follow-up of 3000 bytes, and 4 more follow-ups (9 messages in all)
- **THEN** 8 items come out, in queue order
- **AND** "Run the tests" has `attachments` 2, `can_steer` true and `can_edit` true; "Use X" has `can_steer` false and `can_edit` false; "!ls" has `can_steer` false and `can_edit` false
- **AND** the annotated prompt's text equals the desktop queue's preview of it, with `can_steer` true and `can_edit` false
- **AND** the long follow-up's text is cut to 2048 bytes plus " [trimmed]", with `can_edit` false
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-queue.spec.ts -g "queued messages project with the desktop's preview, flags and caps"`

#### Scenario: The phone view sends the open thread's queue and each change to it

- **WHEN** a test phone subscribes to thread "A", whose store queue holds "first" and "second", while thread "B" holds "other"
- **THEN** the snapshot's `queue` holds "first" and "second" and not "other"
- **AND** after "first" leaves the store queue of "A" and the store emits, the phone gets a change whose `queue` holds only "second"
- **AND** after the queue of "A" empties and the store emits, the phone gets a change with an empty `queue`
- **AND** a store emit that does not change the queue of "A" sends no `queue` field
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-queue.spec.ts -g "the phone view sends the open thread's queue and each change to it"`

### Requirement: The phone's queue commands run the desktop's queue actions

`steer_queued` SHALL run the desktop's Steer of the message and `remove_queued` its Delete. `edit_queued` SHALL replace the text in place, keeping id, place, mode and attachments, and SHALL not touch the desktop composer or its edit. A message not in the queue SHALL get "The queued message is gone.". A Steer or edit that the item's flags do not allow, and an edit text that starts with `/` or `!`, SHALL be refused.

#### Scenario: Phone queue commands run the desktop's queue actions and leave the desktop composer alone

- **WHEN** a running thread's queue holds follow-ups "one" (with one attachment), "two", "three" and a shell command "!ls", the desktop composer of the thread holds the draft "typing" and an open desktop edit of "three", and the phone sends `edit_queued` for "one" with text "one more", `steer_queued` for "two" and `remove_queued` for "!ls"
- **THEN** each answer is `ok` true
- **AND** the driver's last queue holds, in order, "one more" with the same id and its attachment, "two" in steer mode, and "three"; "!ls" is gone
- **AND** the steer and the delete reach the driver exactly as the window's Steer and Delete of the same messages do on a second, identical conversation
- **AND** the desktop composer's draft is still "typing", and its open edit is still on "three"
- **AND** `steer_queued` for "nope" answers "The queued message is gone.", `edit_queued` for "two" (now steer mode) answers "This message cannot be edited on the phone.", and `edit_queued` for "three" with text "/compact" answers "Commands cannot be sent from the phone"; none of them changes the driver's queue
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-queue.spec.ts -g "phone queue commands run the desktop's queue actions and leave the desktop composer alone"`
