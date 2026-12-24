## ADDED Requirements

### Requirement: A thread summary may carry a workflow's progress text

`ThreadSummary` SHALL have an optional `workflow_progress` text. The desktop sets it only on an epic workflow thread. It SHALL be left out of the JSON when it is absent, so a summary without it reads and writes as before. Adding it SHALL not change the protocol version.

#### Scenario: The progress text round-trips and a summary without it is unchanged

- **WHEN** a test serializes and deserializes a `ThreadSummary` with `workflow_progress` "2 of 7 merged - 1 needs you - 1 failed - 1 running"
- **AND** it deserializes the JSON `{"id":"t1","project_id":"p1","title":"Add a banner","status":"idle","needs_you":false}` and serializes it again
- **THEN** the summary with the text comes back equal, and its JSON has the key `workflow_progress` with that text
- **AND** the summary without it has no `workflow_progress` and serializes to the same JSON byte for byte
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol generated thread_summaries_carry_workflow_progress_and_read_without_it`
