## ADDED Requirements

### Requirement: The phone shows a rename or removal of a project at once

When the phone sends a project rename, the project list, the New thread projects and the Run menu SHALL show the new name at once. When it sends a project or worktree removal, that project SHALL leave the project list and the New thread projects at once. A refusal SHALL bring the old name or project back with the error on its header. An accepted result SHALL stay until the desktop's own list has changed. A fresh snapshot after an accepted command or a lost session SHALL show the desktop's list.

#### Scenario: Phone project actions show their result at once

- **WHEN** the core is paired and online with P1, P2 (which offers Remove worktree) and P3, each with one thread, and the user renames P1 to "New", confirms the removal of P2's worktree and confirms the removal of P3, and the desktop answers nothing
- **THEN** the project list is only P1 with the name "New", not pending and with no error; the New thread projects are the same; and the core has sent exactly three `project_command` messages
- **WHEN** the desktop refuses the rename with "no rename" and the removal of P3 with "no removal"
- **THEN** the list shows P1 with its old name and the error "no rename", and P3 with its thread and the error "no removal", and P2 is still gone
- **WHEN** the desktop refuses P2's removal with "no worktree removal"
- **THEN** the list shows P2 with its thread and that error
- **WHEN** the user confirms the removal of P2's worktree again, and the desktop accepts it while its list still has P2, and then sends a state change without P2
- **THEN** P2 is absent from the send on, after the answer and after the change
- **WHEN** the user renames P1 to "Again" and the desktop accepts it, then sends a state change that names P1 "Again", and later one that names it "Other"
- **THEN** the list shows "Again" from the send until the last change, and then "Other"
- **WHEN** the user renames P1 to "Lost" and removes P3, the connection is lost before the answers, and the core reconnects and gets a snapshot with P1 named "Lost" and with P3
- **THEN** the list shows P1 as "Lost" and P3 with its thread, neither has an error, and nothing was sent again
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core project_header phone_project_actions_show_their_result_at_once`

## MODIFIED Requirements

### Requirement: The header menu sends one project command at a time and shows the desktop's answer

While header actions are possible (online and fresh on version 5 or higher), each project SHALL have a menu with only its actions. Each action SHALL send one `project_command`; removes only once confirmed. A project SHALL have at most one pending command; a rename or removal SHALL not show as pending. A refusal SHALL show where the action was taken, or on the header once that Run menu or run view is gone. A lost session SHALL show no header error. Otherwise header actions SHALL send nothing.

#### Scenario: Header actions send one command per project and show the desktop's answer

- **WHEN** the core is paired on a session of version 5 and the desktop sends a snapshot with P1 (icon "aaa", offers Run) and P2 (offers Remove worktree), each with one thread
- **THEN** P1's menu offers Hide icon and Run and not Remove worktree, and P2's menu offers Remove worktree and neither Hide icon nor Run
- **WHEN** the user renames P1 to `"  "` and to "P1", its current name
- **THEN** the core sends nothing
- **WHEN** the user renames P1 to `"  New  "`, then asks to detect P1's icon, then asks to detect P2's icon
- **THEN** the core sends exactly two `project_command` messages: "c1" for P1 with `rename` "New", and "c2" for P2 with `detect_icon`
- **AND** P1 is not pending and its name is "New", and P2 is pending
- **WHEN** the desktop answers "c1" with `ok` false and the error "Workspace name cannot be empty."
- **THEN** P1 has its old name "P1" again, is not pending and shows that error, and P2 is still pending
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
