## ADDED Requirements

### Requirement: The view lists the waiting threads only while the data is current

`ViewModel.waiting_threads` SHALL be the sorted ids of every mirrored thread with `needs_you`, workers and subtask leads included, while the connection is `Online` and the mirror is current. In every other state, the demo included, it SHALL be `None`.

#### Scenario: Waiting threads follow the snapshot and changes, and vanish when the data goes stale

- **WHEN** the core is online and gets a snapshot with threads `w:a` (needs you), `w:b` (not) and a worker `w:k` of `w:b` (needs you)
- **THEN** `waiting_threads` is `Some(["w:a","w:k"])`
- **WHEN** a change clears `needs_you` of `w:a`
- **THEN** `waiting_threads` is `Some(["w:k"])`
- **WHEN** the desktop goes offline, and then the socket reconnects before a new snapshot arrives
- **THEN** `waiting_threads` is `None` in both states, and `Some` again after the new snapshot
- **WHEN** a fresh core starts the demo
- **THEN** `waiting_threads` is `None`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror waiting_threads_follow_the_mirror_only_while_it_is_current`
