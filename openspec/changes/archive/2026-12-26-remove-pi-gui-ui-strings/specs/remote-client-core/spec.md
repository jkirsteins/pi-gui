## MODIFIED Requirements

### Requirement: The view model names the screen and the connection banner

The view model SHALL have a `screen` and a `banner`, so a shell draws them without logic of its own. The screen SHALL be starting before the start event is handled, threads while the core has credentials, and pairing otherwise, with a busy flag while a pairing attempt is still going. The banner SHALL have a title, an optional detail and a tone (neutral, good, warning or error), set by the connection state and the stale flag as the scenario's table says.

#### Scenario: The screen and the banner follow the connection

- **WHEN** test cores are brought, with the test harness and a fake desktop, into each state of the table below
- **THEN** the view's banner has exactly the title, detail and tone of that row, where `-` means no detail:

  | State                                      | Title                    | Detail                                                                                     | Tone    |
  | ------------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------ | ------- |
  | starting                                   | Starting                 | -                                                                                          | neutral |
  | unpaired                                   | Not paired               | Pair with the code from the desktop app's Settings on your Mac.                                | neutral |
  | connecting                                 | Connecting               | -                                                                                          | neutral |
  | online, before the snapshot (stale)        | Waiting for the desktop  | If the desktop app asks, allow this phone.                                                     | neutral |
  | online with a snapshot                     | Online                   | -                                                                                          | good    |
  | desktop offline                            | Desktop offline          | Showing the last view. It is read-only.                                                    | warning |
  | reconnecting, attempt 0                    | Reconnecting             | Showing the last view. It is read-only.                                                    | warning |
  | reconnecting, attempt 5                    | Reconnecting (attempt 5) | Showing the last view. It is read-only.                                                    | warning |
  | in use elsewhere, retrying                 | In use elsewhere         | Another phone is using this desktop. Retrying.                                             | warning |
  | in use elsewhere, not retrying             | In use elsewhere         | This phone is connected in another place. Open the app again to retry.                     | warning |
  | incompatible, phone 1 to 1, desktop 2 to 2 | Update needed            | Update this app. It speaks protocol 1 to 1, and the desktop speaks 2 to 2.                 | error   |
  | incompatible, phone 1 to 1, desktop 0 to 0 | Update needed            | Update the desktop app on your Mac. This app speaks protocol 1 to 1, and the desktop speaks 0 to 0. | error   |
  | revoked                                    | Access revoked           | The desktop removed this phone. Pair again.                                                | error   |

- **AND** the screen is starting before the start event; pairing and not busy when unpaired; pairing and busy after a valid pairing code while the handshake is in flight; threads once the desktop accepted the pairing; and pairing and not busy when revoked
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core screen screen_and_banner_follow_the_connection`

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
- **THEN** the confirmation has the title "Remove P1 from the desktop app? This will not delete any files." and the button "Remove", and the core sends nothing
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

### Requirement: A paired phone keeps its pairing on an incompatible desktop and recovers by itself

When a phone with saved credentials gets an incompatible reply, the core SHALL show incompatible with both ranges, keep its credentials, keep the relay socket open and start no retry. The view SHALL keep the last thread list and transcript, stale and read-only. After the next `online` presence it SHALL run a new handshake, as after any `online` presence. A pairing attempt (no saved credentials) that gets an incompatible reply SHALL still close the socket, as today.

#### Scenario: A phone older and a phone newer than the desktop both get the update screen, and recover when the desktop is compatible again

- **WHEN** in two runs a paired core is online with thread T open and a snapshot that shows T's transcript, the relay sends `offline` presence, and then `online` presence for a restarted fake desktop with the same keys and registry whose versions are (a) 5 to 5, a desktop newer than the phone, and (b) 0 to 0, a desktop older than the phone
- **THEN** the desktop refuses the handshake as incompatible, and the core's state is incompatible with the phone range `SUPPORTED_VERSIONS` and the desktop range of that run
- **AND** the banner is "Update needed" with the detail (a) "Update this app. It speaks protocol 1 to 4, and the desktop speaks 5 to 5." and (b) "Update the desktop app on your Mac. This app speaks protocol 1 to 4, and the desktop speaks 0 to 0.", with the numbers 1 and 4 taken from `SUPPORTED_VERSIONS`, and the tone error
- **AND** the screen is threads, the view keeps the thread list and T's transcript and is stale, and every composer action is disabled
- **AND** the core requests no socket close and no new socket, also when the shell then reports foreground, and it neither writes nor deletes storage
- **AND** when the relay then sends `offline` presence, and then `online` presence for a restarted fake desktop with versions `SUPPORTED_VERSIONS`, the core sends a handshake message without a pairing secret, the desktop accepts it as a known device, the state is online, the core's first frame is `subscribe` for T, and storage is still not written
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core versions a_paired_phone_shows_update_needed_both_ways_and_recovers_by_itself`
