## MODIFIED Requirements

### Requirement: The user starts a new thread from the phone

The view model SHALL have a New thread part: each project with its offers and icon key, whether a start is possible (demo, or online and fresh on version 4 or higher), pending and the error. A start SHALL send one `start_thread` with the offered choices and the id `s-` plus 16 shell random bytes in base64url. One start SHALL be pending at a time. A thread answer SHALL open it; a refusal SHALL show the error. The thread list SHALL list only projects with a thread.

#### Scenario: A start sends the choices and opens the new thread

- **WHEN** the core is paired on a session of version 7 and the desktop sends a snapshot with projects P1 (offers worktree and Spec / Plan, icon "aaa"), P2 (offers worktree only) and P3 (no offers), and threads only in P1
- **THEN** the New thread part is possible, not pending and has no error, and lists P1, P2 and P3 with their offers, P1 with the icon key "icon:P1:aaa" and the others with none
- **AND** the thread list lists only P1
- **WHEN** the user starts a thread in P1 with worktree, Plan and the text "Build it", and starts another one before the answer
- **THEN** the core asks the shell for 16 random bytes once, and sends exactly one `start_thread` with project "P1", environment `worktree`, kind `plan`, text "Build it" and the id `s-` followed by those bytes in unpadded base64url, and the New thread part is pending
- **WHEN** the desktop answers `command_result` with that id, `ok` true and thread "P1:s9", and then a change lists the thread "P1:s9"
- **THEN** the core sends `subscribe` with thread "P1:s9", the New thread part is not pending, and the open thread view is "P1:s9"
- **WHEN** the user starts a thread in P2 with worktree and Plan, and one in P3 with worktree and Spec, each answered `ok`
- **THEN** the core sends `start_thread` for P2 with environment `worktree` and kind `spec`, and for P3 with environment `local` and kind `spec`
- **AND** the three ids differ from each other, and each is `s-` and the bytes of its own random request
- **WHEN** the user starts a thread with the text `"  "`, or for the unknown project "nope"
- **THEN** the core sends nothing
- **WHEN** the desktop goes offline, and separately a core is paired on a session of version 3
- **THEN** in each the New thread part is not possible and a start sends nothing
- **AND** while offline P1 keeps its icon key, and on version 3 no project has an icon key
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_start_sends_the_choices_and_opens_the_new_thread`

#### Scenario: A refused start shows the desktop's error and opens nothing

- **WHEN** the core is paired on a session of version 7, the user starts a thread in P1 with the text "Hi", and the desktop answers `ok` false with the error "Unknown project"
- **THEN** the New thread part shows the error "Unknown project", is not pending, the core sends no `subscribe`, and no thread is open
- **WHEN** the user starts again
- **THEN** the error is cleared while the new start is pending
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_refused_start_shows_the_error_and_opens_nothing`

### Requirement: A start uploads its attachments and then sends its picks

The New thread part SHALL hold its own attachments. A start SHALL upload them like a composer send, with its id as the command and no thread, then send `start_thread` with the upload ids and, on version 6 or higher, the picks. It SHALL be pending with the upload progress meanwhile. A refused upload or a lost connection SHALL send no `start_thread`, show the error and give the attachments back.

#### Scenario: A start with attachments uploads them and then starts with the picks

- **WHEN** the core is paired on a session of version 7 with the projects P1, the shell chooses P1, adds the image "a.png" (3 bytes) and the file "n.txt" (60000 bytes) to the New thread part, adds the file "x.txt" and removes it again
- **THEN** the New thread part lists "a.png" and "n.txt" and nothing else, and the open thread's composer has no attachment
- **WHEN** the shell starts a thread in P1 with environment local, the text "", the model "anthropic" / "claude-b" and the thinking level "low"
- **THEN** the core asks the shell for 16 random bytes, and with X as `s-` and those bytes in unpadded base64url, it sends `upload_start` "X-0" with command X, no thread, kind image, name "a.png" and size 3, and its chunk, and the New thread part is pending with the upload "1 of 2"
- **WHEN** the desktop answers `upload_result` "X-0" `ok` true, the core sends "X-1" in two chunks, and the desktop answers `upload_result` "X-1" `ok` true
- **THEN** the core sends one `start_thread` with id X, project "P1", environment `local`, kind `spec`, text "", model "anthropic" / "claude-b", thinking level "low" and the attachments "X-0" and "X-1"
- **WHEN** the desktop answers `command_result` X `ok` true with thread "P1:s9"
- **THEN** the core opens "P1:s9", and the New thread part has no attachment and no upload
- **WHEN** the shell adds the file "big.txt", starts a thread, and the desktop answers its `upload_result` `ok` false with "big.txt: File is larger than 25 MB."
- **THEN** the core sends no `start_thread`, and the New thread part is not pending, shows that error and lists "big.txt"
- **WHEN** the shell starts again and the connection is lost before the upload ends
- **THEN** the core sends no `start_thread`, and the New thread part is not pending, shows "Not sent: the connection was lost." and lists "big.txt"
- **WHEN** a core paired on a session of version 5 starts a thread in P1 with the text "Hi", the model "anthropic" / "claude-b" and the thinking level "low"
- **THEN** it sends `start_thread` with no model, no thinking level and no attachments
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_start_with_attachments_uploads_them_and_then_starts_with_the_picks`

## ADDED Requirements

### Requirement: A pending phone start survives a connection loss

On version 7 or higher, a session end after the `start_thread` went out SHALL keep the start pending with no error, and the next session of version 7 or higher SHALL send the same `start_thread` again, with the same id and attachments. The core SHALL stop pending and show "Not confirmed: the connection was lost." when it is replaced, refused or revoked, when the next handshake is incompatible, or when the ended or the next session is older than version 7.

#### Scenario: A start pending at a connection loss is sent again with the same id

- **WHEN** the core is paired on a session of version 7, the shell adds the image "a.png" (3 bytes) to the New thread part and starts a thread in P1 with the text "Hi", the upload "X-0" is answered `ok`, and the desktop reads one `start_thread` with id X and the attachments "X-0"
- **AND** the desktop goes offline
- **THEN** the New thread part is pending and has no error
- **WHEN** the desktop comes online and the handshake gives a new session of version 7
- **THEN** the desktop reads exactly one `start_thread` on the new session, equal to the first: id X, project "P1", text "Hi" and the attachments "X-0", and no `upload_start`
- **WHEN** the socket closes with code 1006, the retry timer fires and a new session of version 7 is up
- **THEN** the New thread part is still pending with no error, and the desktop reads exactly one `start_thread` with id X on that session
- **WHEN** the desktop answers `command_result` X with `ok` true and thread "P1:s9"
- **THEN** the core sends `subscribe` with thread "P1:s9", the New thread part is not pending and has no error, and the open thread view is "P1:s9"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_start_pending_at_a_connection_loss_is_sent_again_with_the_same_id`

#### Scenario: A pending start is given up when the core stops reconnecting or the desktop is too old

- **WHEN** the core is paired on a session of version 7, the user starts a thread in P1, and the socket closes with code 4409 (replaced)
- **THEN** the New thread part is not pending and shows "Not confirmed: the connection was lost."
- **WHEN** separately a core is paired on a session of version 7, the user starts a thread, and the desktop refuses the next handshake because it revoked the phone
- **THEN** the New thread part is not pending and shows "Not confirmed: the connection was lost."
- **WHEN** separately a core is paired on a session of version 7, the user starts a thread, the desktop goes offline, and the next handshake finds a desktop that supports only version 8
- **THEN** the state is incompatible, and the New thread part is not pending and shows "Not confirmed: the connection was lost."
- **WHEN** separately a core is paired with a desktop that supports versions 1 to 6, the user starts a thread, and the desktop goes offline
- **THEN** the New thread part is not pending and shows "Not confirmed: the connection was lost."
- **AND** when the desktop comes online and the handshake gives a new session, the desktop reads no `start_thread`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_pending_start_is_given_up_when_the_core_stops_reconnecting_or_the_desktop_is_too_old`
