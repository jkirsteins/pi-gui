## MODIFIED Requirements

### Requirement: The header menu sends one project command at a time and shows the desktop's answer

While header actions are possible (online and fresh on version 5 or higher, not the demo), each project SHALL have a menu with only its actions. Each action SHALL send one `project_command`; removes only once confirmed. A project SHALL have at most one pending command. A refusal SHALL show where the action was taken, or on the project's header once that Run menu or run view is gone. A lost session SHALL show no error on a header. Otherwise header actions SHALL send nothing.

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
- **WHEN** the core is offline; a second core on a session of version 5 had the same snapshot, lost its connection and reconnected, and has had its new handshake but no snapshot on the new session, so its view is stale; a core is paired on a session of version 4 with the same snapshot; and a core runs the demo
- **THEN** in each no project has a menu
- **AND** in the offline core, the stale core and the version 4 core, a rename, hide icon, detect icon, remove, remove worktree, confirm and opening the Run menu send nothing
- **AND** in each, asking to remove shows no confirmation and opening the Run menu shows no Run menu
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header removes_ask_first_and_header_actions_need_an_online_version_5_desktop`

### Requirement: The Run menu lists a project's scripts and starts a run that the phone opens

Opening the Run menu of a project that offers Run SHALL send `scripts_request` and show the answer for that project: the folder and branch line, the groups and each script's running run, or a message when there are no scripts or there is an error. Run SHALL send `run_script` and open the started run. Show SHALL open a running run. Stop SHALL send `stop_run`.

#### Scenario: The Run menu lists scripts, starts one and opens its run

- **WHEN** the core is paired on a session of version 5 and the desktop sends a snapshot with P1 (offers Run), P2 (no Run) and P3 (offers Run), each with one thread
- **AND** the user opens P2's Run menu
- **THEN** the core sends nothing and no Run menu shows
- **WHEN** the user opens P1's Run menu
- **THEN** the core sends `scripts_request` for P1, and P1's Run menu is loading
- **WHEN** the desktop answers `scripts` for P2, and then `scripts` for P1 with the folder "pi-gui", the branch "main" and the group "package.json" holding "root:dev" ("dev", "vite", run "run-a") and "root:build" ("build", "tsc -b")
- **THEN** the menu is still loading after the first answer
- **AND** after the second it is not loading, its subtitle is "Runs in pi-gui on main", and it lists "package.json" with "dev" (run "run-a") and "build" (no run)
- **WHEN** the user stops "run-a" from the menu and the desktop answers `ok` true
- **THEN** the core sent one `project_command` for P1 with `stop_run` "run-a"
- **WHEN** the user runs "root:build" twice before an answer
- **THEN** the core sends exactly one `project_command` for P1 with `run_script` "root:build", and the menu is pending
- **WHEN** the desktop answers `ok` false with the error "build is already running in pi-gui"
- **THEN** the menu shows that error, is not pending, and no run view is open
- **WHEN** the user runs "root:build" again and the desktop answers `ok` true with run "run-b"
- **THEN** no Run menu shows, the run view of "run-b" for P1 is open and loading, and the core sends `watch_run` "run-b"
- **WHEN** the user closes the run view, opens P1's Run menu, and the desktop answers `scripts` for P1 with the folder "pi-gui", no branch and no groups
- **THEN** the subtitle is "Runs in pi-gui" and the message is "No scripts found in package.json or Makefile"
- **WHEN** the user closes and opens P1's Run menu again and the desktop answers with the error "Scripts can only run in a project folder"
- **THEN** the message is "Scripts can only run in a project folder"
- **WHEN** the user taps Show on "run-a" of P1
- **THEN** no Run menu shows, the run view of "run-a" is open, and the core sends `watch_run` "run-a"
- **WHEN** the user closes the run view, opens P1's Run menu, runs "root:build", closes the menu and opens P3's Run menu, and the desktop then answers the run with `ok` false and the error "build is already running in pi-gui"
- **THEN** P3's Run menu shows no error, and P1's header shows "build is already running in pi-gui"
- **WHEN** the user closes P3's Run menu, opens P1's Run menu, runs "root:build", closes the menu and opens P3's Run menu, and the connection is lost before the answer
- **THEN** P3's Run menu shows no error, and P1's header still shows "build is already running in pi-gui" and not "Not confirmed: the connection was lost."
- **WHEN** the core reconnects and the desktop sends the same snapshot again
- **THEN** the view is not stale, and P1's header still shows "build is already running in pi-gui" and not "Not confirmed: the connection was lost."
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core runs the_run_menu_lists_scripts_starts_one_and_opens_its_run`

### Requirement: Archive is offered only when the desktop can take it

A thread row's `can_archive` SHALL be true only online on a fresh view of a version 9 desktop, or in the demo, and while no archive of that row waits for an answer. `ArchiveThread` SHALL send nothing when it is false. A lost connection SHALL end a waiting archive without an error on the project header.

#### Scenario: Archive is offered only on a fresh online version 9 desktop or the demo, once per row

- **WHEN** the phone's rows are read on an online version 8 desktop, on a stale view of a version 9 desktop, offline, online on a fresh version 9 desktop, and in the demo
- **THEN** every row has `can_archive` false in the first three cases, and `ArchiveThread` for a finished thread sends nothing there; every row has `can_archive` true in the last two
- **AND** on the version 9 desktop, after `ArchiveThread` for a finished thread "D", the row "D" has `can_archive` false and a second `ArchiveThread` for "D" sends nothing
- **AND** when the connection is lost before the answer, project "P1" shows no error
- **AND** after the core reconnects and the desktop sends the same snapshot again, project "P1" still shows no error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive archive_is_offered_only_on_a_fresh_online_version_9_desktop_or_the_demo`
