## ADDED Requirements

### Requirement: A thread summary carries optional task fields

`ThreadSummary` SHALL have two optional fields. `task_lead` SHALL be the id of the task's lead, for a worker or helper of a task. `task_threads` SHALL be the task's pills, for a task's lead: a list of `TaskThread` with `id`, `label`, `status` and `needs_you`, in the desktop's order. Both SHALL be left out of the JSON when not set, so a summary without them reads and writes as before.

#### Scenario: Task fields round-trip and a summary without them is unchanged

- **WHEN** a test serializes a `ThreadSummary` with `task_lead` "w:lead" and deserializes it, and does the same with a summary whose `task_threads` holds "Lead" (idle, not needing the user) and "Designer" (running, needing the user)
- **AND** it deserializes the JSON `{"id":"t1","project_id":"p1","title":"Add a banner","status":"idle","needs_you":false}` and serializes it again
- **THEN** both summaries with task fields come back equal, with the fields in the JSON as `task_lead` and `task_threads`
- **AND** the summary without task fields has no `task_lead` and an empty `task_threads`, and serializes to the same JSON byte for byte
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol generated thread_summaries_carry_task_fields_and_read_without_them`
