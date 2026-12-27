## MODIFIED Requirements

### Requirement: The phone archives a thread from its list and asks first when it is not done

`ArchiveThread { thread }` SHALL send the `archive` command at once for a thread whose stage is Done, Merged or Closed. For any other thread it SHALL open the shared confirmation with the title `Archive "<title>"? It is not done.` and the button "Archive". `ConfirmAction` SHALL send the archive and `CancelConfirm` SHALL send nothing. From the moment the archive is sent, the thread's row SHALL be out of the list. It SHALL stay out after the desktop takes the archive, until a `state_change` removes the thread. A refused archive SHALL put the row back and show its error on the thread's project header. A snapshot that still has the thread SHALL list its row again. Each row SHALL say in `archive_asks` whether its archive asks first.

#### Scenario: A finished thread archives at once and a thread that is not done asks first

- **WHEN** a version 9 desktop is online with project "P1" and threads "D" (stage "done", title "Ship it"), "M" (stage "merged"), "X" (stage "closed"), "B" (stage "build", title "Build it") and "N" (no stage, title "Plain chat"), and the user sends `ArchiveThread` for "D", "M" and "X"
- **THEN** three `archive` commands are sent at once, for "D", "M" and "X", and no confirmation opens
- **AND** `ArchiveThread` for "B" sends nothing and opens the confirmation with title `Archive "Build it"? It is not done.` and button "Archive"; `CancelConfirm` closes it and sends nothing
- **AND** `ArchiveThread` for "N" opens the confirmation with title `Archive "Plain chat"? It is not done.`, and `ConfirmAction` closes it and sends one `archive` command for "N"
- **AND** when the desktop answers the archive of "N" with `ok` false and the error "Disk full", project "P1" shows the error "Disk full"; after a `state_change` that removes "D", the list no longer has the row "D"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive a_finished_thread_archives_at_once_and_one_not_done_asks_first`

#### Scenario: An archived row leaves the list at once and returns when the desktop refuses

- **WHEN** a current desktop is online with project "P1" and threads "D" (stage "done"), "M" (stage "merged"), "X" (stage "closed"), "B" (stage "build") and "N" (no stage)
- **THEN** the rows "D", "M" and "X" have `archive_asks` false, and the rows "B" and "N" have it true
- **AND WHEN** the user sends `ArchiveThread` for "D"
- **THEN** the list has no row "D" before the desktop answers
- **AND** after the desktop answers with `ok` true, the list still has no row "D", also before the `state_change` that removes "D" and after it
- **AND WHEN** the user sends `ArchiveThread` for "M" and the desktop answers with `ok` false and the error "Disk full"
- **THEN** the list has no row "M" before the answer; after it, the row "M" is listed with `can_archive` true and project "P1" shows the error "Disk full"
- **AND WHEN** the user sends `ArchiveThread` for "B"
- **THEN** the row "B" is listed while the confirmation is open, and the list has no row "B" after `ConfirmAction`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive an_archived_row_leaves_the_list_at_once_and_returns_when_the_desktop_refuses`

#### Scenario: A snapshot that still has a taken archive lists the row again

- **WHEN** the user sends `ArchiveThread` for the finished thread "D", the desktop answers with `ok` true, and the desktop then sends a snapshot that still has "D"
- **THEN** the list has no row "D" before the snapshot, and has the row "D" after it
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive a_snapshot_that_still_has_a_taken_archive_lists_the_row_again`

### Requirement: Archive is offered only when a current desktop can take it

A thread row's `can_archive` SHALL be true only online on a fresh view of a version 9 desktop. A row whose archive waits for an answer SHALL not be listed. `ArchiveThread` SHALL send nothing when it is false. A lost connection SHALL end a waiting archive without an error on the project header.

#### Scenario: Archive is offered only on a fresh online version 9 desktop, once per row

- **WHEN** the phone's rows are read on an online version 8 desktop, on a stale view of a version 9 desktop, offline, and online on a fresh version 9 desktop
- **THEN** every row has `can_archive` false in the first three cases, and `ArchiveThread` for a finished thread sends nothing there; every row has `can_archive` true in the last
- **AND** on the version 9 desktop, after `ArchiveThread` for a finished thread "D", the row "D" is not listed and a second `ArchiveThread` for "D" sends nothing
- **AND** when the connection is lost before the answer, the row "D" is listed again and project "P1" shows no error
- **AND** after the core reconnects and the desktop sends the same snapshot again, project "P1" still shows no error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive archive_is_offered_only_on_a_fresh_online_version_9_desktop`
