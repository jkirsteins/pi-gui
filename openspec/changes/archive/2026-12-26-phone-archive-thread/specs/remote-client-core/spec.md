## ADDED Requirements

### Requirement: The phone archives a thread from its list and asks first when it is not done

`ArchiveThread { thread }` SHALL send the `archive` command at once for a thread whose stage is Done, Merged or Closed. For any other thread it SHALL open the shared confirmation with the title `Archive "<title>"? It is not done.` and the button "Archive". `ConfirmAction` SHALL send the archive and `CancelConfirm` SHALL send nothing. A refused archive SHALL show its error on the thread's project header.

#### Scenario: A finished thread archives at once and a thread that is not done asks first

- **WHEN** a version 9 desktop is online with project "P1" and threads "D" (stage "done", title "Ship it"), "M" (stage "merged"), "X" (stage "closed"), "B" (stage "build", title "Build it") and "N" (no stage, title "Plain chat"), and the user sends `ArchiveThread` for "D", "M" and "X"
- **THEN** three `archive` commands are sent at once, for "D", "M" and "X", and no confirmation opens
- **AND** `ArchiveThread` for "B" sends nothing and opens the confirmation with title `Archive "Build it"? It is not done.` and button "Archive"; `CancelConfirm` closes it and sends nothing
- **AND** `ArchiveThread` for "N" opens the confirmation with title `Archive "Plain chat"? It is not done.`, and `ConfirmAction` closes it and sends one `archive` command for "N"
- **AND** when the desktop answers the archive of "N" with `ok` false and the error "Disk full", project "P1" shows the error "Disk full"; after a `state_change` that removes "D", the list no longer has the row "D"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive a_finished_thread_archives_at_once_and_one_not_done_asks_first`

### Requirement: Archive is offered only when the desktop can take it

A thread row's `can_archive` SHALL be true only online on a fresh view of a version 9 desktop, or in the demo, and while no archive of that row waits for an answer. `ArchiveThread` SHALL send nothing when it is false. A lost connection SHALL end a waiting archive with "Not confirmed: the connection was lost." on the project header.

#### Scenario: Archive is offered only on a fresh online version 9 desktop or the demo, once per row

- **WHEN** the phone's rows are read on an online version 8 desktop, on a stale view of a version 9 desktop, offline, online on a fresh version 9 desktop, and in the demo
- **THEN** every row has `can_archive` false in the first three cases, and `ArchiveThread` for a finished thread sends nothing there; every row has `can_archive` true in the last two
- **AND** on the version 9 desktop, after `ArchiveThread` for a finished thread "D", the row "D" has `can_archive` false and a second `ArchiveThread` for "D" sends nothing
- **AND** when the connection is lost before the answer, project "P1" shows the error "Not confirmed: the connection was lost."
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive archive_is_offered_only_on_a_fresh_online_version_9_desktop_or_the_demo`
