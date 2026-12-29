## MODIFIED Requirements

### Requirement: A paused tree's queue is saved and survives a restart and a crash

The app SHALL save the waiting messages of every thread of a pausing or paused tree, attachments and thread messages included, on every change, and remove them once Resume has handed them over. After a restart they SHALL wait as before the quit, and Resume SHALL deliver them as within one run. A runtime crash SHALL leave them queued and saved, not moved into the composer. A saved queue that does not decode SHALL stay unchanged, and Resume of its tree SHALL fail with an error naming it.

#### Scenario: A saved queue keeps its attachments and is never overwritten when bad

- **WHEN** the pause store saves a paused tree whose thread T has the queued messages "first", with an image attachment and marked `literal`, "second" from another thread, and "third" from an epic workflow with an app sender and no sender thread ids, and a new store loads it
- **THEN** the new store returns T's three messages in order, with the same ids, texts, modes, `literal` marks, thread message details and image data
- **AND** when T's thread also holds the thread message "fourth" that a Stop held for its next run before the pause, the saved queue lists "fourth" before "second" and "third", once
- **AND** after T's queue is emptied by Resume, a new store loads no queue for T
- **AND** when T's saved queue holds an unknown field, a new store still loads the tree, Resume of T's tree fails with an error that names T's queue file, the file's bytes are unchanged, and another tree still pauses and resumes
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-pause.spec.ts -g "a saved queue keeps its attachments and is never overwritten when bad"`

#### Scenario: A crash during a pause keeps the queue and Resume delivers it once

- **WHEN** thread A has a child C made by `create_child_thread`, which runs in A's runtime process, C's model reply with one tool call is held, A's step runs the project extension tool `crash_on_signal`, and the test runs `send_message_to_thread` from another thread B to C with "held C 4", which returns the status `queued`
- **AND** the test runs `stop_child_thread` from A for C with the reason "test stop 4", C becomes idle, and then the user clicks "Pause" in A's header, after which C's row has `data-sidebar-indicator="user-paused"` at once and, with C selected, its header shows "Paused" and A's title as a link
- **AND** C shows "Paused" while A still pauses, the test runs `send_message_to_thread` from B to C with "queued C 5", the user sends "queued 9" in A's composer, and the test then lets the tool abort A's runtime process
- **THEN** A and C show "Paused", A's view shows exactly one `queued-composer-message` row, which reads "queued 9", C's view shows no `queued-composer-message` row, and neither composer holds "held C 4", "queued C 5" or "queued 9"
- **AND** after the user clicks "Resume", A's next request holds "Interrupted: the pi runtime stopped unexpectedly" and "Paused: the current step was stopped before it finished." exactly once each, and A's requests hold "queued 9" exactly once
- **AND** C's requests after Resume hold "held C 4" and then "queued C 5", each exactly once, and no "Interrupted: the pi runtime stopped unexpectedly", and C's transcript then has one `thread-message-row` whose preview reads "held C 4" and one whose preview reads "queued C 5"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "a crash during a pause keeps the queue and Resume delivers it once"`
