## MODIFIED Requirements

### Requirement: The user starts a new thread from the phone

The view model SHALL have a New thread part: each project with its offers and icon key, whether a start is possible (online and fresh on version 4 or higher), pending and the error. A start SHALL send one `start_thread` with the offered choices, and the id `s-` plus 16 shell random bytes in base64url. One start SHALL be pending at a time. A thread answer SHALL open it; a refusal SHALL show the error. The thread list SHALL list only projects with a thread.

#### Scenario: A start sends the choices and opens the new thread

- **WHEN** the core is paired on a session of version 8 and the desktop sends a snapshot with projects P1 (offers worktree and Lifecycle / Freeform, icon "aaa"), P2 (offers worktree only) and P3 (no offers), and threads only in P1
- **THEN** the New thread part is possible, not pending and has no error, and lists P1, P2 and P3 with their offers, P1 with the icon key "icon:P1:aaa" and the others with none
- **AND** the thread list lists only P1
- **WHEN** the user starts a thread in P1 with worktree, Freeform and the text "Build it", and starts another one before the answer
- **THEN** the core asks the shell for 16 random bytes once, and sends exactly one `start_thread` with project "P1", environment `worktree`, kind `freeform`, text "Build it" and the id `s-` followed by those bytes in unpadded base64url, and the New thread part is pending
- **WHEN** the desktop answers `command_result` with that id, `ok` true and thread "P1:s9", and then a change lists the thread "P1:s9"
- **THEN** the core sends `subscribe` with thread "P1:s9", the New thread part is not pending, and the open thread view is "P1:s9"
- **WHEN** the user starts a thread in P2 with worktree and Freeform, and one in P3 with worktree and Lifecycle, each answered `ok`
- **THEN** the core sends `start_thread` for P2 with environment `worktree` and kind `spec`, and for P3 with environment `local` and kind `spec`
- **AND** the three ids differ from each other, and each is `s-` and the bytes of its own random request
- **WHEN** the user starts a thread with the text `"  "`, or for the unknown project "nope"
- **THEN** the core sends nothing
- **WHEN** the desktop goes offline, and separately a core is paired on a session of version 3
- **THEN** in each the New thread part is not possible and a start sends nothing
- **AND** while offline P1 keeps its icon key, and on version 3 no project has an icon key
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_start_sends_the_choices_and_opens_the_new_thread`

#### Scenario: A refused start shows the desktop's error and opens nothing

- **WHEN** the core is paired on a session of version 8, the user starts a thread in P1 with the text "Hi", and the desktop answers `ok` false with the error "Unknown project"
- **THEN** the New thread part shows the error "Unknown project", is not pending, the core sends no `subscribe`, and no thread is open
- **WHEN** the user starts again
- **THEN** the error is cleared while the new start is pending
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_refused_start_shows_the_error_and_opens_nothing`

