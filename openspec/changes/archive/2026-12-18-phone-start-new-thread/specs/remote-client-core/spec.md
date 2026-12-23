## ADDED Requirements

### Requirement: The user starts a new thread from the phone

The view model SHALL have a New thread part: each project with its offers and icon key, whether a start is possible (in the demo, or online and fresh on version 4 or higher), pending and the error. A start SHALL send one `start_thread` with only the choices the project offers. One start SHALL be pending at a time. An answer with a thread SHALL open it; a refusal SHALL show the error. The thread list SHALL keep listing only projects that have a thread.

#### Scenario: A start sends the choices and opens the new thread

- **WHEN** the core is paired on a session of version 4 and the desktop sends a snapshot with projects P1 (offers worktree and Spec / Plan, icon "aaa"), P2 (offers worktree only) and P3 (no offers), and threads only in P1
- **THEN** the New thread part is possible, not pending and has no error, and lists P1, P2 and P3 with their offers, P1 with the icon key "icon:P1:aaa" and the others with none
- **AND** the thread list lists only P1
- **WHEN** the user starts a thread in P1 with worktree, Plan and the text "Build it", and starts another one before the answer
- **THEN** the core sends exactly one `start_thread` with id "c1", project "P1", environment `worktree`, kind `plan` and text "Build it", and the New thread part is pending
- **WHEN** the desktop answers `command_result` "c1" with `ok` true and thread "P1:s9", and then a change lists the thread "P1:s9"
- **THEN** the core sends `subscribe` with thread "P1:s9", the New thread part is not pending, and the open thread view is "P1:s9"
- **WHEN** the user starts a thread in P2 with worktree and Plan, and one in P3 with worktree and Spec, each answered `ok`
- **THEN** the core sends `start_thread` for P2 with environment `worktree` and kind `spec`, and for P3 with environment `local` and kind `spec`
- **WHEN** the user starts a thread with the text `"  "`, or for the unknown project "nope"
- **THEN** the core sends nothing
- **WHEN** the desktop goes offline, and separately a core is paired on a session of version 3
- **THEN** in each the New thread part is not possible and a start sends nothing
- **AND** while offline P1 keeps its icon key, and on version 3 no project has an icon key
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_start_sends_the_choices_and_opens_the_new_thread`

#### Scenario: A refused start shows the desktop's error and opens nothing

- **WHEN** the core is paired on a session of version 4, the user starts a thread in P1 with the text "Hi", and the desktop answers `ok` false with the error "Unknown project"
- **THEN** the New thread part shows the error "Unknown project", is not pending, the core sends no `subscribe`, and no thread is open
- **WHEN** the user starts again
- **THEN** the error is cleared while the new start is pending
- **WHEN** the connection is lost before the desktop answers
- **THEN** the New thread part is not pending and shows "Not confirmed: the connection was lost."
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_refused_start_shows_the_error_and_opens_nothing`

### Requirement: The demo starts threads and serves a project icon

The demo host SHALL offer New thread. Its project "demo-pi-gui" SHALL offer a worktree and the Spec / Plan choice and have the icon "demo"; "demo-website" SHALL offer neither and have no icon. A demo start SHALL add an idle thread titled with the first line of the text, with the text as its first user entry, and answer with its id. A start whose text is "fail" SHALL be refused with "The demo refused this start.". The demo SHALL serve the icon as a PNG.

#### Scenario: The demo starts threads and serves a project icon

- **WHEN** the core runs the demo
- **THEN** the New thread part is possible and lists "demo-pi-gui" with both offers and the icon key "icon:demo-pi-gui:demo", and "demo-website" with no offers and no icon key, and the thread list's "demo-pi-gui" has the same icon key
- **WHEN** the shell asks for "icon:demo-pi-gui:demo"
- **THEN** the shell gets PNG bytes under that key and its icon state is ready
- **WHEN** the user starts a thread in "demo-pi-gui" with the text "fail"
- **THEN** the New thread part shows "The demo refused this start." and no thread opens
- **WHEN** the user starts a thread in "demo-pi-gui" with worktree, Plan and the text "Build it"
- **THEN** the open thread view is titled "Build it", is idle, and its first entry is the user entry "Build it"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core demo demo_starts_threads_and_serves_a_project_icon`

### Requirement: The core loads project icons page by page and keeps them across threads

The thread list's projects and the New thread part SHALL carry the same icon key. The core SHALL fetch a project icon the shell asks for with `image_request` for thread "" and a `project_icon` source, page by page like other images, and hand the bytes to the shell under its key. The view model SHALL hold each icon key's state. Opening or leaving a thread SHALL keep icon states and an icon in flight. A key that is not the project's current icon, and a missing icon, SHALL be failed.

#### Scenario: Project icons load in pages and survive thread switches

- **WHEN** the core is paired on a session of version 4, the snapshot lists P1 with icon "aaa" and one thread and P2 with icon "bbb", no thread is open, and the shell asks for "icon:P1:aaa"
- **THEN** the thread list's project P1 and the New thread part's P1 both have the icon key "icon:P1:aaa"
- **AND** the core sends `image_request` with thread "", source `project_icon` for project "P1" and icon "aaa", and offset 0
- **WHEN** the user opens a thread and leaves it while the desktop answers with two pages of a PNG
- **THEN** the core asks for the second page at the offset after the first, hands the joined bytes to the shell under "icon:P1:aaa", and the icon state of "icon:P1:aaa" is ready after the thread was left
- **WHEN** the shell asks for "icon:P2:bbb" and the desktop answers `image_missing`, and the shell asks for "icon:P1:old"
- **THEN** both icon states are failed, and the core sends no request for "icon:P1:old"
- **WHEN** the shell asks for "icon:P1:aaa" again after the shell's copy was dropped, the first page is not yet answered, the connection is lost, and the core reconnects to a desktop that supports versions 1 to 3 and sends a snapshot
- **THEN** the core sends no `image_request` with a `project_icon` source on the new session, and the icon state of "icon:P1:aaa" is failed
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread project_icons_load_in_pages_and_survive_thread_switches`
