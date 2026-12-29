## ADDED Requirements

### Requirement: Snapshots and changes may carry the subscribed workflow thread's board

Snapshots and changes SHALL be able to carry the board of the open workflow thread as `workflow`. The board holds the parent task, the counts and slots, the attention list, the steps with their rows, and the design approvals. Each row's status is a kind (`done`, `failed`, `needs_you`, `running`, `queued` or `waiting`) and a status text. A message without a board SHALL read and write exactly as before, so the protocol version SHALL NOT change. Fields and JSON are in design.md, Decision 3.

#### Scenario: The board round-trips and a snapshot without it is unchanged

- **WHEN** a test serializes and deserializes a `state_snapshot` whose `workflow` has the parent task "TASK-1", one attention item, one step named "Step 1" with one row (task "TASK-1.1", kind `needs_you`, label "Needs you", lead "ws:lead") and one row without error or lead, and one approval; and a `state_change` whose `workflow` has no attention item, no approval and a step with an empty `after`; and deserializes the JSON `{"type":"state_snapshot","content":{"seq":1,"projects":[],"threads":[]}}` and serializes it again
- **THEN** both messages with a board come back equal
- **AND** the snapshot's JSON has the row `{"task_id":"TASK-1.1","title":"First","kind":"needs_you","label":"Needs you","lead":"ws:lead"}`, and the row without error or lead has neither key
- **AND** the change's board JSON has no `attention`, `approvals` or `after` key
- **AND** the snapshot without a board has `workflow` absent and serializes to the same JSON byte for byte
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol workflow_board the_board_round_trips_and_a_snapshot_without_it_is_unchanged`
