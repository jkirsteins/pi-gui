## ADDED Requirements

### Requirement: Threads of an archived workflow are listed by their lead and read-only without a button

A summary with `workflow_archived` and no `task_lead` SHALL be listed as a row. A summary with `workflow_archived` SHALL be read-only: the composer SHALL allow nothing, and `read_only` SHALL have the workflow notice and no button. `pills` SHALL have no "Workflow" pill for it. A summary with `workflow_thread` SHALL keep its existing behaviour: hidden from the list, a "Workflow" pill first, and the button "Chat with Workflow".

#### Scenario: A lead of an archived workflow is listed, read-only and has no Workflow pill or button

- **WHEN** the desktop sends a snapshot with a subtask lead L1 (`workflow_archived`, `task_threads`: L1 "Lead" idle; D1 "Designer" idle), its designer D1 (`task_lead` L1, `workflow_archived`), a workflow thread G (`workflow_threads`: G "Workflow"; L2 "TASK-9.1") and its subtask lead L2 (`workflow_thread` G, `task_threads`: L2 "Lead")
- **AND** the user opens L1 and sends "Hi", then opens D1 and sends "Hi"
- **THEN** the list rows are L1 and G, and not D1 or L2
- **AND** with L1 open, the pill labels are "Lead", "Designer", and with D1 open they are the same
- **AND** with L1 open and with D1 open, `read_only` has the notice "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary." and no button, and the composer allows neither send, steer, queue nor stop
- **AND** no `command` frame is sent
- **AND** with L2 open, the pill labels start with "Workflow" and `read_only` has the button "Chat with Workflow" with the target G
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_of_an_archived_workflow_is_listed_and_read_only_without_a_button`
