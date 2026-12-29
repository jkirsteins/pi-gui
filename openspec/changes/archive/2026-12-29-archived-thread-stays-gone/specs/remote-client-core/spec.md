## ADDED Requirements

### Requirement: A refused archive shows its error also after the desktop removed the thread

When the desktop removes a thread, lists it again and then refuses the phone's archive of it, the phone SHALL keep the row out of the list until the refusal. It SHALL then list the row and show the error on the thread's project header.

#### Scenario: A refusal after the desktop took the thread out still shows its error

- **WHEN** the user sends `ArchiveThread` for the finished thread "D", the desktop sends a `state_change` that removes "D", then a `state_change` that lists "D" again, and then answers the archive with `ok` false and the error "Disk full"
- **THEN** the list has no row "D" before the answer
- **AND** after the answer the list has the row "D" with `can_archive` true, and project "P1" shows the error "Disk full"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core archive a_refusal_after_the_desktop_took_the_thread_out_still_shows_its_error`
