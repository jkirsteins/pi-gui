## ADDED Requirements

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
- **WHEN** a core runs the demo and the user toggles "demo-pi-gui"
- **THEN** "demo-pi-gui" is folded and lists no threads
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header folding_stays_on_the_phone_and_survives_a_restart`

### Requirement: "+" opens the New thread sheet with its project chosen

The New thread part SHALL have the project the sheet opens with. `OpenNewThread` with a project the New thread part lists SHALL choose that project. `OpenNewThread` with no project or with a project it does not list, and no `OpenNewThread` yet, SHALL choose the first listed project.

#### Scenario: "+" chooses its project for the New thread sheet

- **WHEN** the core is paired on a session of version 5 and the desktop sends a snapshot with the projects P1, P2 and P3
- **THEN** the New thread part's project is P1
- **WHEN** the user sends `OpenNewThread` with P2
- **THEN** the New thread part's project is P2
- **WHEN** the user sends `OpenNewThread` with no project, and then with the project "nope"
- **THEN** the New thread part's project is P1 after each
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header plus_chooses_its_project_for_the_new_thread_sheet`

### Requirement: The header menu sends one project command at a time and shows the desktop's answer

While header actions are possible (online and fresh on version 5 or higher, not the demo), each project SHALL have a menu with only its actions. Each action SHALL send one `project_command`; removes only once confirmed. A project SHALL have at most one pending command. A refusal or lost session SHALL show where the action was taken, or on the project's header once that Run menu or run view is gone. Otherwise header actions SHALL send nothing.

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
- **THEN** P1 and P2 are not pending and both show "Not confirmed: the connection was lost."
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
- **THEN** P3's Run menu shows no error, and P1's header shows "Not confirmed: the connection was lost."
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core runs the_run_menu_lists_scripts_starts_one_and_opens_its_run`

### Requirement: The run view shows the run's live output as plain text and stops the run

The run view SHALL show the run's header and its output as plain text: ANSI escapes removed, also when split over two messages, and carriage returns applied. It SHALL hold at most 65536 bytes, dropping the oldest whole lines first. Stop SHALL send `stop_run` only while the run runs. `run_missing` SHALL show that the run is gone. Closing SHALL end the watch, and a reconnect on version 5 or higher SHALL watch the open run again.

#### Scenario: The run view shows clean live output, stops the run and follows it after a reconnect

- **WHEN** the core is paired on a session of version 5, the snapshot of the previous scenario is applied, the user taps Show on "run-a" of P1, and the desktop sends `run_output` for "run-a" named "dev" with command "pnpm run dev", state `running`, `replace` true and the text "\u{1b}[31mRED\u{1b}[0m\r\n50%\r100%\n\u{1b}]0;title\u{7}x\u{1b}[3"
- **THEN** the run view is not loading, shows "dev", "pnpm run dev" and the state running, can stop, and its text is "RED\n100%\nx"
- **WHEN** the desktop sends `run_output` for "run-a" with `replace` false and the text "1mY\n", and one for "run-b" with the text "other"
- **THEN** the text is "RED\n100%\nxY\n"
- **WHEN** the desktop sends `run_output` for "run-a" with `replace` false and 700 lines of 99 "a" characters, each ending with "\n"
- **THEN** the text is at most 65536 bytes, does not contain "RED", starts with a whole line of 99 "a" characters, and ends with "\n"
- **WHEN** the user stops the run twice before an answer
- **THEN** the core sends exactly one `project_command` for P1 with `stop_run` "run-a", and the run view is pending and cannot stop
- **WHEN** the desktop answers `ok` false with the error "Unknown run"
- **THEN** the run view shows "Unknown run" and is not pending
- **WHEN** the user stops the run again, taps Show on the run "run-c" of P1 before the answer, and the desktop answers `ok` false with the error "Unknown run"
- **THEN** the run view of "run-c" is open and shows no error, P1's header shows "Unknown run", and the core sent `watch_run` "run-c"
- **WHEN** the user taps Show on "run-a" of P1 again
- **THEN** the run view of "run-a" is open and the core sends `watch_run` "run-a"
- **WHEN** the desktop sends `run_output` for "run-a" with state `failed`, the end label "Exit code 3", `replace` false and the text ""
- **THEN** the run view shows the state failed and "Exit code 3", cannot stop, and a stop sends nothing
- **WHEN** the connection is lost and the core reconnects to a desktop of version 5
- **THEN** on the new session the core sends `subscribe` and then `watch_run` "run-a"
- **WHEN** the desktop sends `run_missing` for "run-a"
- **THEN** the run view shows "This run is no longer available."
- **WHEN** the user closes the run view
- **THEN** the core sends `watch_run` with no run, and no run view is open
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core runs the_run_view_shows_clean_live_output_stops_the_run_and_follows_it_after_a_reconnect`
