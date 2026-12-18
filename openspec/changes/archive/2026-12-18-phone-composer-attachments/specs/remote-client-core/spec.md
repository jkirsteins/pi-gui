## ADDED Requirements

### Requirement: The composer holds the attachments the shell adds

The core SHALL keep the open thread's composer attachments with their bytes, list them in the composer view without bytes, and hand each image to the shell once through the image effect. It SHALL allow attachments only on an open, current thread on protocol version 3 or higher, add one only when the thread it names is the open one, refuse one over 25 MB with an error, remove one on request, and clear them when a thread opens or closes.

#### Scenario: Attachments are added, shown, removed and refused

- **WHEN** a paired core on a version 3 session has the idle thread T open
- **THEN** the composer view can attach and lists no attachment
- **WHEN** the shell sends `Attach` for thread T with the image "a.png" with 1000 bytes and then with the file "notes.txt" with 10 bytes
- **THEN** the composer view lists, in order, attachment 1, an image "a.png" of 1000 bytes with the key "draft:1", and attachment 2, a file "notes.txt" of 10 bytes with no key
- **AND** the shell got exactly one image effect, with the key "draft:1" and exactly those 1000 bytes
- **WHEN** the shell sends `Attach` for thread T with the file "big.bin" with 26214401 bytes
- **THEN** the list does not change, and the composer error is "big.bin is larger than 25 MB."
- **WHEN** the shell sends `RemoveAttachment` for attachment 1
- **THEN** the composer view lists only "notes.txt"
- **WHEN** the shell opens thread U
- **THEN** the composer view lists no attachment
- **WHEN** the shell then sends `Attach` for thread T with the image "late.png" with 10 bytes
- **THEN** U's composer view still lists no attachment, and the shell gets no further image effect
- **AND** separately, a core on a version 2 session, a core in the demo, and a core whose view is stale each cannot attach, and `Attach` adds nothing to their lists
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core uploads attachments_are_added_shown_removed_and_refused`

### Requirement: Sending with attachments uploads them one by one, paced under the relay's limit, and then sends the message

Send, steer or queue with attachments, with or without text, SHALL upload them in order and then send one command naming them. Upload frames SHALL go at most one per 50 ms tick, with at most 32 chunks the desktop has not acknowledged, and no image request while the send runs. The composer SHALL show progress and allow no other send meanwhile. A send SHALL continue when the user leaves its thread. Details are in design.md, decision 8.

#### Scenario: Attachments upload in order with progress and then the message is sent

- **WHEN** a paired core on a version 3 session has the idle thread T open and holds the image "a.png" of 100000 bytes and the file "notes.txt" of 10 bytes, and the shell sends `Send` with the text ""
- **THEN** the desktop gets nothing yet
- **WHEN** the shell's timer fires every 50 ms
- **THEN** the desktop gets, one per tick, `upload_start` with the upload "c1-0", the command "c1", the thread T, the kind image, the name "a.png" and the size 100000, then `upload_chunk`s for "c1-0" at the offsets 0, 48000 and 96000, whose data decodes to exactly the bytes of "a.png" at those offsets
- **AND** the composer view lists no attachment, is pending, cannot send, steer or queue, and shows upload 1 of 2 at 0 percent
- **WHEN** the desktop sends `upload_ack` for "c1-0" with 48000 bytes received
- **THEN** the composer view shows upload 1 of 2 at 47 percent
- **WHEN** the desktop sends `upload_result` for "c1-0" with `ok` true
- **THEN** on the next two ticks the desktop gets `upload_start` for "c1-1" with the kind file, the name "notes.txt" and the size 10, and one `upload_chunk` with those 10 bytes, and the view shows upload 2 of 2
- **WHEN** the desktop sends `upload_result` for "c1-1" with `ok` true
- **THEN** the desktop gets the `command` "c1" for T with the action `send`, the text "" and the attachments "c1-0" and "c1-1", and the view shows no upload and is still pending
- **WHEN** the desktop answers `command_result` "c1" with `ok` true
- **THEN** the composer view is not pending, has no error and lists no attachment
- **AND** separately, with T running, `Steer` "s" with one attachment ends with the action `steer`, the text "s" and that upload id, and `Queue` "q" with one attachment ends with the action `queue`
- **AND** separately, a send whose user opens thread U during the upload still ends with the `command` for T after the last `upload_result`, and while T's upload runs, U's composer with an attachment cannot send
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core uploads attachments_upload_in_order_with_progress_and_then_the_message_is_sent`

#### Scenario: A 25 MB upload stays under the relay's rate limit, also when acknowledgements stall

- **WHEN** a paired core on a version 3 session with thread T open sends one file of 26214400 bytes, and a test desktop answers `upload_ack` after every 8th chunk and `upload_result` with `ok` true after the last one
- **AND** every frame the core sends, heartbeat pings included, is fed at the moment it is sent into a token bucket with the burst and the rate of `RATE_BURST` and `RATE_PER_SECOND` read from `apps/relay/src/limits.ts`
- **THEN** the desktop gets all 547 chunks in order, no two upload frames are sent less than 50 ms apart, the bucket never runs out, and the `command` follows the last `upload_result`
- **WHEN**, separately, the test desktop stops acknowledging after its first `upload_ack` and stays silent for 10 seconds
- **THEN** the core has at most 32 chunks of bytes out beyond the acknowledged bytes, sends no chunk for the rest of the silence, and sends the next chunk within one tick after the next `upload_ack`
- **AND** a bucket that gets all frames sent during the silence at the moment it ends never runs out
- **WHEN**, separately, the shell sends `LoadImage` for an attachment of T while the upload runs
- **THEN** the core sends no `image_request` until the upload's send ends, and then sends one
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core uploads a_25_mb_upload_stays_under_the_relay_rate_limit_also_when_acknowledgements_stall`

### Requirement: A failed upload sends no message and says why

When the desktop refuses an upload or the session ends during a send, the core SHALL send nothing more for it. When its thread is open, the composer SHALL show the desktop's error, or "Not sent: the connection was lost.", and get the attachments back in order. When the thread is not open, the attachments SHALL be dropped without an error.

#### Scenario: A refused or interrupted upload sends nothing and gives the attachments back

- **WHEN** a paired core on a version 3 session with thread T open sends a message with the image "a.png" and the file "b.txt", and the desktop answers `upload_result` for "c1-0" with `ok` false and the error "a.png: Image is larger than 10 MB."
- **THEN** the composer error is "a.png: Image is larger than 10 MB.", the composer view is not pending and lists "a.png" and "b.txt" in that order
- **AND** advancing the timer by 1 second sends no frame
- **WHEN** the user sends again, and the socket closes during the first upload
- **THEN** the composer error is "Not sent: the connection was lost." and the composer view lists "a.png" and "b.txt"
- **AND** after the core reconnects and gets a snapshot, it sends no upload frame and no `command` for them
- **WHEN**, separately, the user sends, opens thread U during the upload, and the desktop then refuses it
- **THEN** U's composer has no error and lists no attachment, and the core sends no `command` for T
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core uploads a_refused_or_interrupted_upload_sends_nothing_and_gives_the_attachments_back`
