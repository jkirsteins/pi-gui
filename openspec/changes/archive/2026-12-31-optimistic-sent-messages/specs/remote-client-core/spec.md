## MODIFIED Requirements

### Requirement: A failed upload sends no message and says why

When the desktop refuses an upload, or a session older than protocol version 16 ends during a send, the core SHALL send nothing more for it. If its thread is open, the composer SHALL show the reason and get the attachments back in order; otherwise they SHALL be dropped without an error. Once a message was delivered, cancelled, moved into the composer or ended with the pairing, the core SHALL hold no copy of its attachments outside the composer. A failed message SHALL keep one copy.

#### Scenario: A refused or interrupted upload sends nothing and gives the attachments back

- **WHEN** a paired core on a session of the newest version with thread T open sends a message with the image "a.png" and the file "b.txt" under the id A, and the desktop answers `upload_result` for "A-0" with `ok` false and the error "a.png: Image is larger than 10 MB."
- **THEN** the composer error is "a.png: Image is larger than 10 MB.", the composer view is not pending and lists "a.png" and "b.txt" in that order
- **AND** advancing the timer by 1 second sends no frame
- **WHEN**, separately, on a version 3 session, the user sends the same, and the socket closes during the first upload
- **THEN** the composer error is "Not sent: the connection was lost." and the composer view lists "a.png" and "b.txt"
- **AND** after the core reconnects and gets a snapshot, it sends no upload frame and no `command` for them
- **WHEN**, separately, on a session of the newest version, the user sends, opens thread U during the upload, and the desktop then refuses it
- **THEN** U's composer has no error and lists no attachment, and the core sends no `command` for T

#### Scenario: No copy of an attachment stays after its message ended

- **WHEN**, on a session of the newest version, a message with a file of 5,000,011 bytes ends in these ways: (a) the desktop refuses the upload and the user removes the file from the composer; (b) the desktop refuses it while U is open; (c) the desktop answers `ok` true to the message; (d) the desktop answers `ok` false to it while U is open; and, after a loss during the upload and with U open, (e) the user cancels it, (f) the next snapshot marks T as needing the user, (g) T is not listed for 5 seconds, (h) the user unpairs, (i) the desktop refuses the new upload
- **THEN** the test process, whose allocator counts live allocations of exactly 5,000,011 bytes, had one before each end, and has none after (a), (b), (c), (e) and (h)
- **AND** after (d), (f), (g) and (i) it has one, which belongs to the failed message, and none once the user edits that message and removes the file from the composer

### Requirement: An unanswered message goes out again with its id

When a session of protocol version 16 or later ends before the desktop answered a message, the message SHALL wait again with the same id, before newer ones, as "Not confirmed. Checks when connected" and without Cancel. A waiting message whose id is in the shown transcript or queue SHALL be hidden. The core SHALL NOT send to an older desktop a message that may have left before, or one read back after a restart; such a message SHALL fail with "Not confirmed: the connection was lost."

#### Scenario: An unanswered message goes out again with its id

- **WHEN** a paired core on a version 16 session with T open sends "one" with the id A, and the socket closes before the answer
- **THEN** T lists "one" as "Not confirmed. Checks when connected", not cancellable, and the composer is empty with no error and not pending
- **WHEN** the user sends "two", and the core reconnects and gets a snapshot that has the message id A, in two runs, (a) in a user entry of T's transcript, (b) in T's queue
- **THEN** in both T lists "two" but not "one", the desktop gets `send` "one" with the id A again, and after `ok` true `send` "two"
- **WHEN**, separately, the same loss happens on a version 15 session
- **THEN** T lists no waiting message, the composer is empty with no error, T shows "one" as a failed message with the reason "Not confirmed: the connection was lost.", and after a reconnect no command goes out
- **WHEN**, separately, in two runs, "one" waits and is saved as never sent, every write then fails, and the core reconnects on (a) a version 15 session, (b) a version 16 session
- **THEN** in both `send` "one" goes out once
- **WHEN** a new core starts with the same stores and connects to a desktop of version 15
- **THEN** in both no command goes out, and T shows "one" as a failed message with the reason "Not confirmed: the connection was lost."

### Requirement: A waiting message never answers a card

A waiting message SHALL fail when its open thread shows a card, its other thread's row needs the user, its thread is not listed 5 seconds after the snapshot, or the desktop refuses it. The core SHALL never send to an unlisted thread. The reason SHALL be as in the scenario, or "Not confirmed: the connection was lost." when the core stops a message the desktop may have. Each SHALL become a failed message of its thread, with no limit on their number.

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
- **WHEN**, separately, T shows an open card, the socket closes, and the user types "text" and sends
- **THEN** the composer does not allow send, "text" stays the draft, nothing waits, and no `answer` goes out after the next snapshot

### Requirement: A message with attachments waits in memory

A message with attachments that is sent without a connection, or is unanswered when a session of protocol version 16 or later ends, SHALL wait with its attachments, in memory only. After the next snapshot the core SHALL upload them from the start and then send the message.

#### Scenario: A message with attachments waits and uploads again after a loss

- **WHEN** a paired core on a version 16 session with thread T open sends "look" with the image "a.png" under the id A, and the socket closes during the upload
- **THEN** T's waiting messages show "look" with the attachment name "a.png", the composer has no error, no attachment and no upload, and the phone's stores hold neither the text nor the image
- **WHEN** the user opens thread U, and the core reconnects and gets a snapshot
- **THEN** the desktop gets `upload_start` for "A-0", all bytes of "a.png", and after its `upload_result` with `ok` true one `send` for T with the id A, the text "look" and that upload
- **WHEN** the socket closes before the desktop answers, and the core reconnects and gets a snapshot
- **THEN** the core uploads "a.png" again and sends the same `send` with the id A, and after `ok` true T has no waiting message
- **WHEN**, separately, "a.png" is in T's composer, the socket closes, and the user sends "later"
- **THEN** "later" waits with "a.png", and both go out after the next snapshot
- **WHEN**, separately, "look" waits in T with "a.png", U is open, the upload starts after the snapshot, and before its `upload_result` with `ok` true a new snapshot does not list T
- **THEN** no command goes out, and after T is listed again T shows "look" with "a.png" as a failed message with the reason "Not sent: the desktop does not list the thread."

## REMOVED Requirements

### Requirement: Interim put-back of a failed message on the phone

**Reason**: It was interim until this change. A failed message now shows in the transcript.
**Migration**: See `sent-messages`, "A message that fails to send stays in the transcript".
