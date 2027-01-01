## MODIFIED Requirements

### Requirement: Sending with attachments uploads them one by one, paced under the relay's limit, and then sends the message

Send, steer or queue with attachments, with or without text, SHALL upload them in order and then send one command naming them. Upload frames SHALL go at most one per 50 ms tick, with at most 32 chunks the desktop has not acknowledged, and no image request while the send runs. The composer SHALL show progress. A send SHALL continue when the user leaves its thread. Below protocol version 16 the composer SHALL allow no other send meanwhile.

#### Scenario: Attachments upload in order with progress and then the message is sent

- **WHEN** a paired core on a session of the newest version has the idle thread T open and holds the image "a.png" of 100000 bytes and the file "notes.txt" of 10 bytes, and the shell sends `Send` with the text "" under the id A
- **THEN** the desktop gets nothing yet
- **WHEN** the shell's timer fires every 50 ms
- **THEN** the desktop gets, one per tick, `upload_start` with the upload "A-0", the command A, the thread T, the kind image, the name "a.png" and the size 100000, then `upload_chunk`s for "A-0" at the offsets 0, 48000 and 96000, whose data decodes to exactly the bytes of "a.png" at those offsets
- **AND** the composer view lists no attachment, is pending, can send, and shows upload 1 of 2 at 0 percent
- **WHEN** the desktop sends `upload_ack` for "A-0" with 48000 bytes received
- **THEN** the composer view shows upload 1 of 2 at 47 percent
- **WHEN** the desktop sends `upload_result` for "A-0" with `ok` true
- **THEN** on the next two ticks the desktop gets `upload_start` for "A-1" with the kind file, the name "notes.txt" and the size 10, and one `upload_chunk` with those 10 bytes, and the view shows upload 2 of 2
- **WHEN** the desktop sends `upload_result` for "A-1" with `ok` true
- **THEN** the desktop gets the `command` A for T with the action `send`, the text "" and the attachments "A-0" and "A-1", and the view shows no upload and is still pending
- **WHEN** the desktop answers `command_result` A with `ok` true
- **THEN** the composer view is not pending, has no error and lists no attachment
- **AND** separately, with T running, `Steer` "s" with one attachment ends with the action `steer`, the text "s" and that upload id, and `Queue` "q" with one attachment ends with the action `queue`
- **AND** separately, a send whose user opens thread U during the upload still ends with the `command` for T after the last `upload_result`
- **AND** separately, on a version 3 session, the composer cannot send, steer or queue while the upload runs

#### Scenario: A 25 MB upload stays under the relay's rate limit, also when acknowledgements stall

- **WHEN** a paired core on a version 3 session with thread T open sends one file of 26214400 bytes, and a test desktop answers `upload_ack` after every 8th chunk and `upload_result` with `ok` true after the last one
- **AND** every frame the core sends, heartbeat pings included, is fed at the moment it is sent into a token bucket with the burst and the rate of `RATE_BURST` and `RATE_PER_SECOND` read from `apps/relay/src/limits.ts`
- **THEN** the desktop gets all 547 chunks in order, no two upload frames are sent less than 50 ms apart, the bucket never runs out, and the `command` follows the last `upload_result`
- **WHEN**, separately, the test desktop stops acknowledging after its first `upload_ack` and stays silent for 10 seconds
- **THEN** the core has at most 32 chunks of bytes out beyond the acknowledged bytes, sends no chunk for the rest of the silence, and sends the next chunk within one tick after the next `upload_ack`
- **AND** a bucket that gets all frames sent during the silence at the moment it ends never runs out
- **WHEN**, separately, the shell sends `LoadImage` for an attachment of T while the upload runs
- **THEN** the core sends no `image_request` until the upload's send ends, and then sends one

### Requirement: A failed upload sends no message and says why

When the desktop refuses an upload, the core SHALL send nothing more for its message. The message SHALL become a failed message in its own thread, with its text, its attachments and the reason. Below protocol version 16, a refusal or a lost session SHALL instead give the attachments back to the composer of the open thread. Once a message was delivered, cancelled, edited or unpaired, the core SHALL hold no copy of its attachments outside the composer.

#### Scenario: A refused or interrupted upload sends nothing and gives the attachments back

- **WHEN** a paired core on a version 3 session with thread T open sends a message with the image "a.png" and the file "b.txt", and the desktop refuses the first upload with the error "a.png: Image is larger than 10 MB."
- **THEN** the composer error is "a.png: Image is larger than 10 MB.", the composer view is not pending and lists "a.png" and "b.txt" in that order
- **AND** advancing the timer by 1 second sends no frame
- **WHEN**, separately, the user sends the same, and the socket closes during the first upload
- **THEN** the composer error is "Not sent: the connection was lost." and the composer view lists "a.png" and "b.txt"
- **AND** after the core reconnects and gets a snapshot, it sends no upload frame and no `command` for them
- **WHEN**, separately, the user sends the same, opens thread U during the upload, and the desktop then refuses it
- **THEN** U's composer has no error and lists no attachment, and the core sends no `command` for T

#### Scenario: No copy of an attachment stays after its message ended

- **WHEN**, on a session of the newest version, a message with a file of 5,000,011 bytes ends in these ways: (a) the desktop refuses the upload while T is open; (b) the desktop refuses it while U is open; (c) the desktop answers `ok` true to the message; (d) the desktop answers `ok` false to it while U is open; and, after a loss during the upload and with U open, (e) the user cancels it, (f) the next snapshot marks T as needing the user, (g) T is not listed for 5 seconds, (h) the user unpairs, (i) the desktop refuses the new upload
- **THEN** the test process, whose allocator counts live allocations of exactly 5,000,011 bytes, had one before each end, and has none after (c), (e) and (h)
- **AND** after (a), (b), (d), (f), (g) and (i) it has one, which belongs to the failed message, and none once the user edits that message and removes the file from the composer

### Requirement: A message sent without a connection waits and is sent once, in order

Without a snapshot of the current session, a send SHALL wait, listed in its thread with "Sends when connected" and Cancel. After the snapshot the core SHALL send these with the action `send` in every thread, oldest first, each after the answer to the one before in its thread. A new message there SHALL wait behind them and keep its action. With a snapshot, a waiting message SHALL show "Sending" with Cancel, and one on its way "Sending" without Cancel.

#### Scenario: Messages sent while reconnecting go out in order, once each

- **WHEN** a paired core on a version 16 session shows the idle thread T, the socket closes, and the user sends "one", "two" and "four" in T, cancels "four", opens thread U and sends "three"
- **THEN** no frame goes out, T lists "one" and "two" and U lists "three", each with "Sends when connected" and cancellable, and both composers are empty with no error
- **WHEN** the core reconnects
- **THEN** no command goes out before the snapshot
- **WHEN** the snapshot shows T running
- **THEN** the desktop gets one `send` "one" for T and one `send` "three" for U, with different message ids, and T shows "one" as "Sending", not cancellable, and "two" as "Sending", cancellable
- **WHEN** the user opens T and queues "five", and the desktop then answers `ok` true to each command as it comes
- **THEN** it gets `send` "two" only after the answer to "one", and `queue` "five" only after the answer to "two"
- **AND** no thread lists a waiting message, "four" was never sent, and after another reconnect and snapshot no command goes out

## ADDED Requirements

### Requirement: The next message can be sent during an upload

From protocol version 16 the user SHALL be able to send the next message in any thread while attachments upload. It SHALL show as "Sending" at once and keep its own attachments. It SHALL go out after the desktop answered the messages before it in its thread.

#### Scenario: Messages sent during an upload go out after it, each with its own files

- **GIVEN** a paired core on a session of the newest version with the idle thread T open, and "one" with the image "a.png" is uploading
- **WHEN** the user adds the file "b.txt" and sends "two", and then sends "three"
- **THEN** the next view lists "one" with "a.png", "two" with "b.txt" and "three" with no file, each once and each as "Sending", and the composer is empty
- **WHEN** the desktop takes each upload and answers `ok` true to each command
- **THEN** it gets `send` "one" with the upload of "a.png", then `send` "two" with the upload of "b.txt", then `send` "three", each only after the answer to the one before
- **WHEN**, separately, the user opens thread U during the upload and sends "two" with "b.txt" there
- **THEN** T gets "one" with "a.png", and U gets "two" with "b.txt"
- **WHEN**, separately, the desktop refuses the upload of "a.png" with "too big"
- **THEN** T shows "one" with "a.png" as a failed message with the reason "too big", and the desktop gets "two" and then "three"
