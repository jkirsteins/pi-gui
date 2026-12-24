## ADDED Requirements

### Requirement: The view lists the threads that do not wait, only while the data is current

`ViewModel.settled_threads` SHALL be the sorted ids of every mirrored thread without `needs_you`, workers and subtask leads included, while the connection is `Online` and the mirror is current. In every other state, the demo included, it SHALL be `None`. A thread the mirror has not received yet SHALL not be in it.

#### Scenario: Settled threads follow the snapshot and later pages, and vanish when the data goes stale

- **WHEN** the core is online and gets a snapshot with threads `w:a` (needs you) and `w:b` (not), and then a change on the same sequence that adds a worker `w:k` of `w:b` (needs you) and a thread `w:c` (not)
- **THEN** `settled_threads` is `Some(["w:b"])` after the snapshot and `Some(["w:b","w:c"])` after the change
- **WHEN** a change clears `needs_you` of `w:a`
- **THEN** `settled_threads` is `Some(["w:a","w:b","w:c"])`
- **WHEN** the desktop goes offline, and then the socket reconnects before a new snapshot arrives
- **THEN** `settled_threads` is `None` in both states, and `Some` again after the new snapshot
- **WHEN** a fresh core starts the demo
- **THEN** `settled_threads` is `None`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror settled_threads_follow_the_mirror_only_while_it_is_current`
