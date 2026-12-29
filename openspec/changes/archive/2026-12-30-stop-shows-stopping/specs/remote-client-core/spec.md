## ADDED Requirements

### Requirement: A lost connection ends a stop on the phone

When the session ends, the core SHALL drop every held stop and SHALL NOT send it again. A stop with no answer SHALL show "Not confirmed: the connection was lost." After the reconnect the composer SHALL show the thread's real state.

#### Scenario: A stop that waits at a connection loss gives way to the real state

- **WHEN** a paired core shows the running thread T, and the user presses Stop
- **THEN** the composer view is stopping, running and not pending, `can_stop` is false, and steer and queue are allowed
- **WHEN** the socket closes before the answer
- **THEN** the composer view is not stopping and has the error "Not confirmed: the connection was lost."
- **WHEN** the core is online again and the snapshot has T running
- **THEN** the composer view is running and not stopping, `can_stop` is true, and the desktop reads no second stop
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror a_stop_waiting_at_a_connection_loss_gives_way_to_the_real_state`

## MODIFIED Requirements

### Requirement: The core mirrors the desktop projection and exposes view models

The core SHALL mirror the desktop's projection. A full snapshot replaces the mirror, and a numbered change applies only on the last applied push. For another base the core SHALL ignore the change and send one `subscribe`. The view model SHALL hold the threads by project, the open thread's transcript with paging, and its composer. From protocol version 16 the command id of a send, steer or queue SHALL be its message id, and no other send is allowed while the core waits for its random bytes.

#### Scenario: The thread list follows the snapshot and changes and recovers from a gap

- **WHEN** the desktop sends a snapshot with sequence 1, projects P1 and P2 and threads with titles, statuses (idle, running, failed), lifecycle stages, backlog tasks and needs-you marks; then a change 2 on 1 that renames a thread and marks it running; then a change 3 on 2 that adds a thread, removes another and gives a new order; then a change 5 on 4; then a change 6 on 5; then a snapshot with sequence 7
- **THEN** after each applied push the thread list shows each project's threads in the desktop's order, with title, status, stage, backlog task and needs-you mark
- **AND** the changes 5 and 6 change nothing, the core sends exactly one `subscribe` for both, and the snapshot 7 replaces the list
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror thread_list_follows_snapshot_and_changes_and_recovers_from_a_gap`

#### Scenario: An open thread streams new entries and pages older ones

- **WHEN** the user opens thread T and the desktop answers with a snapshot whose transcript of T holds entries 40 to 59, where entry 59 is a streaming assistant entry; then changes carry T's transcript from index 59 with longer text, then entry 59 done and a new entry 60; then a change carries a transcript for another thread; then the user asks for older entries twice before the answer, the desktop answers with entries 20 to 39, the user asks again and the desktop answers with entries 0 to 19
- **THEN** the core sends `subscribe` with thread T, and the thread view shows entries 40 to 59 with entry 59 streaming and older entries available
- **AND** entry 59's text grows with each change, then entry 59 is done and entry 60 follows it, and the change for the other thread changes nothing
- **AND** the first ask sends one `page_request` for T before index 40 and the second ask sends nothing; the view then shows entries 20 to 59, and after the last page entries 0 to 60 with no older entries available, and a further ask sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror open_thread_streams_and_pages_older_entries`

#### Scenario: The composer sends, steers, queues and stops

- **WHEN** the open thread T is idle and the user sends "Hi" and the desktop answers ok; then T is running and the user steers with "Use X", queues "Then Y" and stops; the desktop answers ok to the steer and the queue, and refuses the stop with the error "Thread busy"; the user also sends an empty text and a text of only spaces
- **THEN** while T is idle the composer allows send only, and while T is running it allows steer, queue and stop but not send
- **AND** each action sends one `command` frame for T, with the actions send, steer, queue and stop with their texts; on a version 16 session the first three have three different ids, each `m-` and the hex of the 16 random bytes the core asked the shell for before that frame, and the stop has the id `c1`; on a version 15 session the ids are `c1` to `c4` and the core asks for no 16 random bytes; the composer is pending until the steer and the queue are answered, and not pending while only the stop waits; and the refused stop shows "Thread busy"
- **AND** the empty and blank texts send nothing
- **AND** on the version 16 session, a second `Send` before the shell gives the random bytes sends nothing, so one frame goes out
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror composer_sends_steers_queues_and_stops`

### Requirement: The composer view carries the model, the thinking level, the run state and staleness

`ComposerView` SHALL have `model` and `thinking_level`: the open thread's held pick when there is one, else the value of its summary. It SHALL have `running`, true when the open thread runs and the view is not stale, and `stale`, equal to the view model's `stale`. It SHALL have `stopping`, true when the core holds a stop of the open thread and `running` is true. While `stopping` is true, `can_stop` SHALL be false. A waiting stop SHALL NOT make the composer pending.

#### Scenario: The composer view follows the summary, the run state and the connection

- **WHEN** a paired core shows thread T open, idle, with the model "claude-bridge:claude-opus-5-5" and the thinking level "medium"
- **THEN** the composer view has that model and thinking level, and is not running and not stale
- **WHEN** a change makes T running
- **THEN** the composer view is running
- **WHEN** the relay reports the desktop offline
- **THEN** the composer view is stale and not running, and still has the model and the thinking level
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror composer_view_follows_the_summary_the_run_state_and_the_connection`
