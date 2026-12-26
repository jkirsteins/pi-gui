## ADDED Requirements

### Requirement: The phone has no demo mode

The core SHALL have no demo host, demo events or demo state, and the pairing screen no "Try demo" button. Pairing SHALL be the only way past the pairing screen. The core, the iOS app and `docs/remote-architecture.md` SHALL not mention a demo, and the iOS app SHALL have no seams `PI_TEST_COMPOSER` and `PI_TEST_NEW_THREAD`.

#### Scenario: No demo and no demo test seam is left in the core, the iOS app or the remote architecture doc

- **WHEN** `git grep` searches the tracked files under `crates/pi-remote-core` and `apps/ios`, and the file `docs/remote-architecture.md`, for "demo" in any case, and for `PI_TEST_COMPOSER` and `PI_TEST_NEW_THREAD`
- **THEN** it finds nothing
- **Verified by:** `sh -c '! git grep -n -i -E "demo|PI_TEST_COMPOSER|PI_TEST_NEW_THREAD" -- crates/pi-remote-core apps/ios docs/remote-architecture.md'`

### Requirement: The core sends the phone's push token to the desktop on each new session

The shell SHALL pass each APNs device token it gets to the core with the event `PushToken { token }`, as lowercase hex. The core SHALL keep the latest token in memory. It SHALL send `push_registration` with the token at once when a session with the desktop is open, and again each time a new session opens.

#### Scenario: The token goes to the desktop at once and again on each new session

- **WHEN** a paired core gets `PushToken` with token T1 before its session opens, then its session opens, then it gets `PushToken` with token T2, then the desktop goes offline and comes back and a new session opens
- **THEN** the fake desktop reads `push_registration` with T1 once after the first session opens, then `push_registration` with T2, then `push_registration` with T2 once after the new session opens
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core push the_push_token_goes_to_the_desktop_on_every_session`

### Requirement: Archive is offered only when a current desktop can take it

A thread row's `can_archive` SHALL be true only online on a fresh view of a version 9 desktop, and while no archive of that row waits for an answer. `ArchiveThread` SHALL send nothing when it is false. A lost connection SHALL end a waiting archive without an error on the project header.

#### Scenario: Archive is offered only on a fresh online version 9 desktop, once per row

- **WHEN** the phone's rows are read on an online version 8 desktop, on a stale view of a version 9 desktop, offline, and online on a fresh version 9 desktop
- **THEN** every row has `can_archive` false in the first three cases, and `ArchiveThread` for a finished thread sends nothing there; every row has `can_archive` true in the last
- **AND** on the version 9 desktop, after `ArchiveThread` for a finished thread "D", the row "D" has `can_archive` false and a second `ArchiveThread` for "D" sends nothing
- **AND** when the connection is lost before the answer, project "P1" shows no error
- **AND** after the core reconnects and the desktop sends the same snapshot again, project "P1" still shows no error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive archive_is_offered_only_on_a_fresh_online_version_9_desktop`

## MODIFIED Requirements

### Requirement: The core pairs from a scanned code and reconnects with stored credentials

The `pi-remote-core` crate SHALL pair from a scanned code, save the credentials, and reconnect with them and no secret. Its relay phone id SHALL come from the secret through `PairingSecret::phone_id`. Its state SHALL be one of starting, unpaired, connecting, online, desktop offline, reconnecting, in use elsewhere, incompatible and revoked. A relay close because this phone connected again SHALL stop retrying until a foreground report.

#### Scenario: A scanned code pairs, and a relaunch reconnects from stored credentials

- **WHEN** a core starts with empty storage, and the user scans, with no device name, the pairing code of a fake desktop with relay URL `wss://relay.test/`, room id `room-1` and a secret of 16 bytes of value 5, and the socket opens and the relay reports the desktop online
- **THEN** the core connects to `wss://relay.test/v1/rooms/room-1/phone/WH2zbxNIaypRgFiPHCdroA`, asks the shell for no 16-byte random value, and sends one handshake message that carries the secret, and the fake desktop's `respond` reports a newly paired device
- **AND** the state is starting before the start event, and then goes unpaired, connecting, online; the core saves credentials once; its first frame after the handshake is `subscribe` with no thread; and after the desktop's snapshot the view is not stale
- **AND** a new core that starts with those saved credentials connects to the same URL with the same phone id, the desktop accepts it as a known device without a secret, and its state goes starting (before the start event), connecting, online
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing pairs_from_a_scanned_code_and_reconnects_from_stored_credentials`

#### Scenario: A bad code, a refused pairing, an incompatible desktop, a revoked phone and a replaced socket stop retrying

- **WHEN** in five runs: (a) the user scans text that is not a pairing code; (b) a first pairing is refused because the secret expired; (c) the desktop supports only protocol version 2; (d) a phone with stored credentials is refused because the desktop revoked its key; (e) a paired core is online with a snapshot and thread T open, and the relay closes its socket with code 4409
- **THEN** (a) the state stays unpaired with the pairing error "invalid code", and the core requests no socket; (b) the state is unpaired with the pairing error "refused" and nothing is saved; (c) the state is incompatible and names the phone range 1 to 1 and the desktop range 2 to 2, and nothing is saved; (d) the state is revoked and the stored credentials are deleted, and when the user then scans a new pairing code whose secret is 16 bytes of value 6, the scan makes the core ask the shell for one 32-byte random value and no other random value, and the core connects with the phone id `Jf3CPoTYBrOgApw5lrXhXQ`, which differs from the revoked pairing's id; in (b), (c) and (d) the core requests a socket close for that connection right after the desktop's reply; (e) the state is in use elsewhere, the view keeps the thread list and T's transcript, is stale, and every composer action is disabled
- **AND** in (b), (c) and (d) the core requests no retry timer and no new socket, even after the shell reports foreground and 10 minutes of fake time pass
- **AND** in (e) the core requests no retry timer and no new socket in 10 minutes of fake time or after a network change; a foreground report then connects once to the same URL; when that socket is also closed with 4409 the state is in use elsewhere again and 10 more minutes start nothing; after the next foreground report the desktop accepts the phone as a known device without a secret, the state is online, and storage is not written
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing ending_answers_stop_retrying`

### Requirement: Shells drive the core through one FFI object, and the core needs no Apple API

The crate SHALL export one FFI object with BoltFFI that takes bincode events and effect outputs and returns bincode effect requests and the bincode view model, and it SHALL NOT panic on bytes it cannot decode. Every effect (socket, secure storage, time, randomness) SHALL be a Crux effect of the core. The crate SHALL build for a target that is not an Apple platform, and the Swift types of its shell interface SHALL generate with cargo alone.

#### Scenario: A shell drives the core through the FFI object

- **WHEN** a test calls the FFI object's `update` with the bincode of the start event, resolves the storage request it returns by its id with the bincode of stored credentials, resolves the connect request that this returns by its id with the bincode of an opened socket, resolves the timer request that this returns by its id with the bincode of unit, reads the view, and calls `update` with bytes that are not an event
- **THEN** the storage answer returns a socket connect request and the decoded view is in the connecting state, the opened socket returns a timer request, and the timer answer returns a new timer request
- **AND** the bytes that are not an event return an empty list and leave the view unchanged
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core ffi a_shell_drives_the_core_through_the_ffi_bridge`

#### Scenario: The core builds without Apple APIs and its Swift types generate

- **WHEN** the script adds the Rust target `x86_64-unknown-linux-gnu`, runs `cargo check` of the core library for it, and runs the typegen test with the `facet_typegen` feature
- **THEN** the check succeeds
- **AND** the typegen test writes Swift into a temporary folder that declares the event, the view model and the operations of the render, socket, storage, random and timer effects, and declares none of the core's internal events
- **Verified by:** `node scripts/check-remote-core-portable.mjs`

### Requirement: The view model names the screen and the connection banner

The view model SHALL have a `screen` and a `banner`, so a shell draws them without logic of its own. The screen SHALL be starting before the start event is handled, threads while the core has credentials, and pairing otherwise, with a busy flag while a pairing attempt is still going. The banner SHALL have a title, an optional detail and a tone (neutral, good, warning or error), set by the connection state and the stale flag as the scenario's table says.

#### Scenario: The screen and the banner follow the connection

- **WHEN** test cores are brought, with the test harness and a fake desktop, into each state of the table below
- **THEN** the view's banner has exactly the title, detail and tone of that row, where `-` means no detail:

  | State                                      | Title                    | Detail                                                                                     | Tone    |
  | ------------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------ | ------- |
  | starting                                   | Starting                 | -                                                                                          | neutral |
  | unpaired                                   | Not paired               | Pair with the code from pi-gui Settings on your Mac.                                       | neutral |
  | connecting                                 | Connecting               | -                                                                                          | neutral |
  | online, before the snapshot (stale)        | Waiting for the desktop  | If pi-gui asks, allow this phone.                                                          | neutral |
  | online with a snapshot                     | Online                   | -                                                                                          | good    |
  | desktop offline                            | Desktop offline          | Showing the last view. It is read-only.                                                    | warning |
  | reconnecting, attempt 0                    | Reconnecting             | Showing the last view. It is read-only.                                                    | warning |
  | reconnecting, attempt 5                    | Reconnecting (attempt 5) | Showing the last view. It is read-only.                                                    | warning |
  | in use elsewhere, retrying                 | In use elsewhere         | Another phone is using this desktop. Retrying.                                             | warning |
  | in use elsewhere, not retrying             | In use elsewhere         | This phone is connected in another place. Open the app again to retry.                     | warning |
  | incompatible, phone 1 to 1, desktop 2 to 2 | Update needed            | Update this app. It speaks protocol 1 to 1, and the desktop speaks 2 to 2.                 | error   |
  | incompatible, phone 1 to 1, desktop 0 to 0 | Update needed            | Update pi-gui on your Mac. This app speaks protocol 1 to 1, and the desktop speaks 0 to 0. | error   |
  | revoked                                    | Access revoked           | The desktop removed this phone. Pair again.                                                | error   |

- **AND** the screen is starting before the start event; pairing and not busy when unpaired; pairing and busy after a valid pairing code while the handshake is in flight; threads once the desktop accepted the pairing; and pairing and not busy when revoked
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core screen screen_and_banner_follow_the_connection`

### Requirement: The composer view carries the model, the thinking level, the run state and staleness

`ComposerView` SHALL have `model` and `thinking_level`, copied from the open thread's summary, `running`, true when the open thread runs and the view is not stale, and `stale`, equal to the view model's `stale`.

#### Scenario: The composer view follows the summary, the run state and the connection

- **WHEN** a paired core shows thread T open, idle, with the model "claude-bridge:claude-opus-5-5" and the thinking level "medium"
- **THEN** the composer view has that model and thinking level, and is not running and not stale
- **WHEN** a change makes T running
- **THEN** the composer view is running
- **WHEN** the relay reports the desktop offline
- **THEN** the composer view is stale and not running, and still has the model and the thinking level
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror composer_view_follows_the_summary_the_run_state_and_the_connection`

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
- **AND** separately, a core on a version 2 session and a core whose view is stale each cannot attach, and `Attach` adds nothing to their lists
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core uploads attachments_are_added_shown_removed_and_refused`

### Requirement: The user starts a new thread from the phone

The view model SHALL have a New thread part: each project with its offers and icon key, whether a start is possible (online and fresh on version 4 or higher), pending and the error. A start SHALL send one `start_thread` with the offered choices and the id `s-` plus 16 shell random bytes in base64url. One start SHALL be pending at a time. A thread answer SHALL open it; a refusal SHALL show the error. The thread list SHALL list only projects with a thread.

#### Scenario: A start sends the choices and opens the new thread

- **WHEN** the core is paired on a session of version 8 and the desktop sends a snapshot with projects P1 (offers worktree and Spec / Plan, icon "aaa"), P2 (offers worktree only) and P3 (no offers), and threads only in P1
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

- **WHEN** the core is paired on a session of version 8, the user starts a thread in P1 with the text "Hi", and the desktop answers `ok` false with the error "Unknown project"
- **THEN** the New thread part shows the error "Unknown project", is not pending, the core sends no `subscribe`, and no thread is open
- **WHEN** the user starts again
- **THEN** the error is cleared while the new start is pending
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_refused_start_shows_the_error_and_opens_nothing`

### Requirement: A tapped notification opens its thread

The shell SHALL pass a tapped notification's `thread` value to the core with the event `NotificationOpened { thread }`. When the core has credentials, it SHALL open that thread as `OpenThread` does. While the core is still starting, it SHALL keep the thread and open it once the stored credentials load, before the first `subscribe`. Without credentials, the core SHALL ignore the event.

#### Scenario: A tap opens its thread on a cold launch and while another thread is open

- **WHEN** a core with stored credentials gets `NotificationOpened` for thread `w1:s1` before `Start`, then starts, loads its credentials and opens a session with a desktop whose snapshot lists threads `w1:s1` and `w2:s2`
- **THEN** the first `subscribe` the desktop reads names thread `w1:s1`, and the view's open thread is `w1:s1`
- **WHEN** the core then gets `NotificationOpened` for thread `w2:s2`
- **THEN** the desktop reads `subscribe` for thread `w2:s2`, and the view's open thread is `w2:s2`
- **WHEN** a core with no stored credentials gets `NotificationOpened` for thread `w1:s1`, starts and loads nothing
- **THEN** the view shows the pairing screen and has no open thread
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core push a_tap_opens_its_thread_on_a_cold_launch_and_while_another_thread_is_open`

### Requirement: Projects fold on the phone only, and the phone remembers them

`ToggleProject` SHALL fold or unfold a listed project in every state and send nothing to the desktop. A folded project SHALL list no threads and count its waiting, running and rolled-up running rows; an unfolded one SHALL count 0. The core SHALL save the folded ids through the `Prefs` effect as `{"folded":[...]}`, sorted, after each toggle, and load them at start. Preferences that do not decode SHALL fold nothing.

#### Scenario: Folding stays on the phone and survives a restart

- **WHEN** a core with stored credentials and no saved preferences starts, is paired on a session of version 5, and the desktop sends a snapshot where P1 has the threads A (idle, needs you), B (running), C (idle, rolled-up running), D (failed) and E (idle), and P2 has the idle thread F
- **AND** the user toggles P1
- **THEN** P1 is folded, lists no threads and has the active count 3, and P2 is not folded, lists F and has the active count 0
- **AND** the desktop reads no message from the core after the snapshot, and the core's last preference save is `{"folded":["P1"]}`
- **WHEN** the desktop goes offline and the user toggles P2 twice
- **THEN** P2 is folded after the first toggle and not folded after the second, and the last preference save is `{"folded":["P1"]}`
- **WHEN** a new core starts with the same credentials and the saved preferences, and the desktop sends the same snapshot
- **THEN** P1 is folded with the active count 3, and P2 is not folded
- **WHEN** a new core starts with the saved preferences "not json" and gets the same snapshot
- **THEN** no project is folded
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header folding_stays_on_the_phone_and_survives_a_restart`

### Requirement: The header menu sends one project command at a time and shows the desktop's answer

While header actions are possible (online and fresh on version 5 or higher), each project SHALL have a menu with only its actions. Each action SHALL send one `project_command`; removes only once confirmed. A project SHALL have at most one pending command. A refusal SHALL show where the action was taken, or on the project's header once that Run menu or run view is gone. A lost session SHALL show no error on a header. Otherwise header actions SHALL send nothing.

#### Scenario: Header actions send one command per project and show the desktop's answer

- **WHEN** the core is paired on a session of version 5 and the desktop sends a snapshot with P1 (icon "aaa", offers Run) and P2 (offers Remove worktree), each with one thread
- **THEN** P1's menu offers Hide icon and Run and not Remove worktree, and P2's menu offers Remove worktree and neither Hide icon nor Run
- **WHEN** the user renames P1 to `"  "` and to "P1", its current name
- **THEN** the core sends nothing
- **WHEN** the user renames P1 to `"  New  "`, then asks to detect P1's icon, then asks to detect P2's icon
- **THEN** the core sends exactly two `project_command` messages: "c1" for P1 with `rename` "New", and "c2" for P2 with `detect_icon`
- **AND** P1 and P2 are pending
- **WHEN** the desktop answers "c1" with `ok` false and the error "Workspace name cannot be empty."
- **THEN** P1 is not pending and shows that error, and P2 is still pending
- **WHEN** the user asks to hide P1's icon
- **THEN** P1 shows no error, and the core sends "c3" for P1 with `hide_icon`
- **WHEN** the connection is lost before "c2" and "c3" are answered
- **THEN** P1 and P2 are not pending and neither shows an error
- **WHEN** the core reconnects and the desktop sends the same snapshot again
- **THEN** P1 and P2 still show no error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header header_actions_send_one_command_per_project_and_show_the_answer`

#### Scenario: Removes ask first, and header actions need an online version 5 desktop

- **WHEN** the core is paired on a session of version 5 with the snapshot of the previous scenario, and the user asks to remove P1
- **THEN** the confirmation has the title "Remove P1 from pi-gui? This will not delete any files." and the button "Remove", and the core sends nothing
- **WHEN** the user cancels
- **THEN** there is no confirmation and the core has sent nothing
- **WHEN** the user asks to remove P1's worktree, which P1 does not offer
- **THEN** there is no confirmation and the core sends nothing
- **WHEN** the user asks to remove P2's worktree
- **THEN** the confirmation has the title "Remove worktree P2? This removes the git worktree from disk." and the button "Remove worktree"
- **WHEN** the user confirms
- **THEN** the core sends one `project_command` for P2 with `remove_worktree`, and there is no confirmation
- **WHEN** the user asks to remove P1, the desktop goes offline, and the user confirms
- **THEN** the core sends nothing and there is no confirmation
- **WHEN** the core is offline; a second core on a session of version 5 had the same snapshot, lost its connection and reconnected, and has had its new handshake but no snapshot on the new session, so its view is stale; and a core is paired on a session of version 4 with the same snapshot
- **THEN** in each no project has a menu
- **AND** in the offline core, the stale core and the version 4 core, a rename, hide icon, detect icon, remove, remove worktree, confirm and opening the Run menu send nothing
- **AND** in each, asking to remove shows no confirmation and opening the Run menu shows no Run menu
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header removes_ask_first_and_header_actions_need_an_online_version_5_desktop`

### Requirement: The New thread part holds the chosen project's models and thinking levels

When the shell chooses a project, the core SHALL ask for its New thread options on version 6 or higher. The New thread part SHALL list the chosen project's models with the default marked, its thinking levels, its default level, and whether attaching is possible. An answer for another project SHALL be ignored. Below version 6 the core SHALL ask nothing and offer none of these. Details are in design.md, decision 4.

#### Scenario: New thread options follow the chosen project

- **WHEN** the core is paired on a session of version 6, the desktop sends a snapshot with the projects P1 and P2, and the shell chooses P1
- **THEN** the core sends `new_thread_options_request` for P1
- **WHEN** the desktop answers `new_thread_options` for P1 with the models "anthropic" / "claude-x" "Claude X" and "anthropic" / "claude-b" "Claude B", the default model "anthropic" / "claude-x", the thinking levels "low" and "high" and the default thinking level "high"
- **THEN** the New thread part lists those two models in that order, only "claude-x" marked as the default, the thinking levels "low" and "high", the default thinking level "high", and attaching is possible
- **WHEN** the shell chooses P2, and the desktop then answers a second `new_thread_options` for P1
- **THEN** the core sends `new_thread_options_request` for P2, and the New thread part lists no models and no thinking levels
- **WHEN** a core is paired on a session of version 5 and the shell chooses P1
- **THEN** it sends no `new_thread_options_request`, and its New thread part lists no models and no thinking levels and attaching is not possible
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread new_thread_options_follow_the_chosen_project`

### Requirement: The composer holds the open thread's model options

When a thread opens on version 7 or higher, the core SHALL ask for its model options, and ask again after a resync when it holds none. The composer SHALL list the open thread's models and thinking levels. An answer for another thread SHALL be ignored. Below version 7 the core SHALL ask nothing and list none. Details are in design.md, decision 4.

#### Scenario: Thread model options follow the open thread

- **WHEN** the core is paired on a session of version 7, the desktop sends a snapshot with the idle threads T1 and T2, and the shell opens T1
- **THEN** the core sends `thread_model_options_request` for T1
- **WHEN** the desktop answers `thread_model_options` for T1 with the models "anthropic" / "claude-x" "Claude X" and "anthropic" / "claude-b" "Claude B" and the thinking levels "low" and "high"
- **THEN** the composer lists those two models in that order and the thinking levels "low" and "high", and the user can pick
- **WHEN** the shell opens T2, and the desktop then answers a second `thread_model_options` for T1
- **THEN** the core sends `thread_model_options_request` for T2, and the composer lists no models and no thinking levels
- **WHEN** the core reconnects to a desktop of version 6 with T2 open
- **THEN** it sends no `thread_model_options_request`, and the composer lists no models and no thinking levels and the user cannot pick
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core thread_model thread_model_options_follow_the_open_thread`

### Requirement: The view lists the threads that do not wait, only while the data is current

`ViewModel.settled_threads` SHALL be the sorted ids of every mirrored thread without `needs_you`, workers and subtask leads included, while the connection is `Online` and the mirror is current. In every other state it SHALL be `None`. A thread the mirror has not received yet SHALL not be in it.

#### Scenario: Settled threads follow the snapshot and later pages, and vanish when the data goes stale

- **WHEN** the core is online and gets a snapshot with threads `w:a` (needs you) and `w:b` (not), and then a change on the same sequence that adds a worker `w:k` of `w:b` (needs you) and a thread `w:c` (not)
- **THEN** `settled_threads` is `Some(["w:b"])` after the snapshot and `Some(["w:b","w:c"])` after the change
- **WHEN** a change clears `needs_you` of `w:a`
- **THEN** `settled_threads` is `Some(["w:a","w:b","w:c"])`
- **WHEN** the desktop goes offline, and then the socket reconnects before a new snapshot arrives
- **THEN** `settled_threads` is `None` in both states, and `Some` again after the new snapshot
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror settled_threads_follow_the_mirror_only_while_it_is_current`

### Requirement: The backlog screen watches the shown project and collects its pages

On version 10, opening the backlog SHALL ask for the projects and show the last shown project, or else the first. The core SHALL watch the shown project and show a list only once all pages of its newest revision arrived. It SHALL watch again after a reconnect and stop when the backlog closes. Below version 10 it SHALL offer no backlog and send no backlog message. Details are in design.md, decisions 4 and 6.

#### Scenario: The backlog watches the shown project and shows only complete lists

- **WHEN** the core is paired on a session of version 10, the desktop sends a snapshot with the projects P1, P2 and P3, and the shell sends `OpenBacklog`
- **THEN** `backlog_available` is true, the core sends `backlog_projects_request`, and the backlog view has the title "Backlog", no projects and the message "Loading tasks..."
- **WHEN** the desktop answers `backlog_projects` with no projects
- **THEN** the message is "No backlog yet" with the detail "None of your folders has a Backlog.md backlog."
- **WHEN** the shell sends `CloseBacklog` and `OpenBacklog`, and the desktop answers `backlog_projects` with P1 "One" and P2 "Two"
- **THEN** the core sends `backlog_watch` with no project, then `backlog_projects_request`, then `backlog_watch` for P1
- **AND** the view lists P1, selected, and P2, its title is "One", and its message is "Loading tasks..."
- **WHEN** the desktop sends a `backlog_list` for P1 with the revision 1, `start` 0, `total` 3, the statuses "To Do" and "Done", and the tasks TASK-1 and TASK-2, both "To Do"
- **THEN** the message is still "Loading tasks..." and there are no groups
- **WHEN** the desktop sends the revision 1 page with `start` 2 and the task TASK-3
- **THEN** the view has no message and one group "To Do" with TASK-1, TASK-2 and TASK-3
- **WHEN** the desktop sends a revision 2 page with `start` 0, `total` 2 and TASK-1, then a revision 1 page with `start` 1 and TASK-9, then a complete revision 3 list for P2
- **THEN** the view still shows TASK-1, TASK-2 and TASK-3
- **WHEN** the desktop sends the revision 2 page with `start` 1 and TASK-2
- **THEN** the view shows TASK-1 and TASK-2
- **WHEN** the shell sends `SearchBacklog` "x" and then `PickBacklogProject` P2
- **THEN** the core sends `backlog_watch` for P2, and the view's query is empty, its title is "Two" and its message is "Loading tasks..."
- **WHEN** the desktop sends a page for P2 with the problem `cli_missing` "Backlog.md CLI not found."
- **THEN** the message has the title "Backlog.md CLI not found", the detail "The Backlog view reads tasks through the backlog command. Install it with:" and the command "npm i -g backlog.md"
- **WHEN** the core reconnects on a new session of version 10
- **THEN** it sends `backlog_watch` for P2
- **WHEN** the shell sends `CloseBacklog`, then `OpenBacklog`, and the desktop answers `backlog_projects` with P1 and P2
- **THEN** the core sends `backlog_watch` with no project, then `backlog_projects_request`, then `backlog_watch` for P2, the last shown project
- **WHEN** the core reconnects to a desktop of version 9 while the backlog of P2 is open
- **THEN** `backlog_available` is false and the view has no backlog
- **WHEN** the shell then sends `PickBacklogProject` P1, `OpenBacklogTask` for P1 "TASK-1", `CloseBacklog` and `OpenBacklog`
- **THEN** the core sends no backlog message, and the view has no backlog
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core backlog the_backlog_watches_the_shown_project_and_shows_only_complete_lists`

### Requirement: The New project part offers the desktop's suggested base folders

The view model SHALL have a New project part: whether New project is possible (online and fresh on version 11 or higher), the suggested folders, pending and the error. `OpenNewProject` SHALL send `new_project_options_request` when New project is possible. Each folder in the answer SHALL become a row with its path, a hint and whether it is the default; the first folder is the default. The hint rules are in design.md, decision 4.

#### Scenario: The New project part shows the desktop's folders with the default first

- **WHEN** the core is paired on a session of version 11 and the desktop sends a snapshot with the project P1
- **THEN** the New project part is possible, not pending, has no error and no folders
- **WHEN** the user sends `OpenNewProject`
- **THEN** the core sends one `new_project_options_request`
- **WHEN** the desktop answers with the folders `/a` (names "one", "two", "three", count 5), `/b` (name "two", count 1), `/c` (names "x" and "y", count 2) and `/d` (no names, count 0)
- **THEN** the folders are, in order: `/a` with the hint "Has one, two, three and 2 more" and the default mark, `/b` with "Has two", `/c` with "Has x and y", and `/d` with no hint, and only `/a` has the default mark
- **WHEN** the desktop goes offline
- **THEN** the New project part is not possible
- **WHEN** separately a core is paired on a session of version 10 and the user sends `OpenNewProject`
- **THEN** its New project part is not possible and the core sends no `new_project_options_request`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_project the_new_project_part_shows_the_desktops_folders_with_the_default_first`

### Requirement: The thread view shows the open thread's queue and its actions

`ThreadView.queue` SHALL follow the open thread's `queue` from snapshots and changes, and clear when another thread opens. Queue actions SHALL be allowed only on a writable thread with no pending command, online on a fresh view of a version 12 desktop. Each action SHALL be offered when allowed and the desktop's flag allows it. `SteerQueued` and `RemoveQueued` SHALL send their command only when offered. A refusal SHALL show as the composer error.

#### Scenario: The open thread's queue follows the desktop and its actions are gated

- **WHEN** a version 12 desktop is online, the phone opens thread "T", and the snapshot's queue holds "q1" ("Run the tests", 2 attachments, `can_steer` and `can_edit`) and "q2" ("Fix this line", neither flag)
- **THEN** `ThreadView.queue` holds "q1" and "q2" in order with their texts and attachment counts; "q1" has `can_steer`, `can_edit` and `can_delete`; "q2" has only `can_delete`
- **AND** `SteerQueued` for "q2" sends nothing, `SteerQueued` for "q1" sends `steer_queued` for "q1", and while it waits every item has all three actions false
- **AND** when the desktop refuses with "The queued message is gone.", the composer error is that text, and `RemoveQueued` for "q2" sends `remove_queued` for "q2"
- **AND** a change with a queue of only "q2" leaves only "q2" in the view, and a change with an empty queue empties it
- **AND** the queue is empty after the phone opens another thread
- **AND** on an online version 11 desktop, on a stale view of a version 12 desktop, and on a read-only worker thread, the items show with all three actions false, and `SteerQueued` and `RemoveQueued` send nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core queue the_open_threads_queue_follows_the_desktop_and_its_actions_are_gated`

## REMOVED Requirements

### Requirement: A demo host in the core simulates a desktop

**Reason**: The phone no longer has a demo mode. The user chose to retire it.

**Migration**: None. Paired connections to a desktop are the only host. A later epic subtask adds a shared client core with its own test host.

### Requirement: The demo starts threads and serves a project icon

**Reason**: The phone no longer has a demo mode. The user chose to retire it.

**Migration**: None. Starting threads and project icons on a paired desktop stay covered by "The user starts a new thread from the phone".

### Requirement: The demo threads carry intents

**Reason**: The phone no longer has a demo mode. The user chose to retire it.

**Migration**: None. Intents from a paired desktop stay covered by the thread intent requirements.

### Requirement: The demo confirms an understanding live

**Reason**: The phone no longer has a demo mode. The user chose to retire it.

**Migration**: None. The demo was the only source of this behaviour.

### Requirement: The core sends the phone's push token to the desktop on every session

**Reason**: The requirement named a demo case. It returns without that case, under a new name, in ADDED Requirements.

**Migration**: See "The core sends the phone's push token to the desktop on each new session".

### Requirement: Archive is offered only when the desktop can take it

**Reason**: The requirement named a demo case. It returns without that case, under a new name, in ADDED Requirements.

**Migration**: See "Archive is offered only when a current desktop can take it".
