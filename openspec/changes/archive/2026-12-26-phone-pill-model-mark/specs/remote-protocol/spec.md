## MODIFIED Requirements

### Requirement: A thread summary carries optional task and workflow fields

`ThreadSummary` SHALL have these optional fields: `rolled_up_running`, `task_lead`, `task_threads`, `workflow_thread` and `workflow_threads`. A pill (`TaskThread`) SHALL have `id`, `label`, `status`, `needs_you` and the optional fields `rolled_up_running` and `provider`. `provider` is the provider id of the pill's thread, for example "claude-bridge". Each optional field SHALL be left out of the JSON when it is empty or false, so a summary without them reads and writes as before.

#### Scenario: Task and workflow fields round-trip and a summary without them is unchanged

- **WHEN** a test serializes and deserializes a `ThreadSummary` with `task_lead` "w:lead"; one whose `task_threads` holds "Lead" (idle, not needing the user) and "Designer" (running, needing the user, `provider` "claude-bridge"); and one with `rolled_up_running` true, `workflow_thread` "w:flow" and `workflow_threads` holding "Workflow" and "TASK-9.1" (idle, `rolled_up_running` true)
- **AND** it deserializes the JSON `{"id":"t1","project_id":"p1","title":"Add a banner","status":"idle","needs_you":false}` and serializes it again
- **THEN** every summary with the new fields comes back equal, with the fields in the JSON under those names
- **AND** the "Lead" pill's JSON has no `provider` key
- **AND** the summary without them has `rolled_up_running` false, no `task_lead` or `workflow_thread`, empty `task_threads` and `workflow_threads`, and serializes to the same JSON byte for byte
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol generated thread_summaries_carry_task_fields_and_read_without_them`
