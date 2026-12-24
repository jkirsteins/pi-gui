## ADDED Requirements

### Requirement: A thread row carries a workflow thread's progress text

Each `ThreadRow` SHALL have an optional `workflow_progress`: the `workflow_progress` of its summary, unchanged. A row with it is a workflow row. A row without it SHALL be drawn as before. A state change that carries the thread SHALL update the row's text, or clear it when the summary has none.

#### Scenario: A workflow row carries the desktop's text and follows changes, other rows have none

- **WHEN** the desktop sends a snapshot with a workflow thread F with `workflow_progress` "1 of 4 merged - 1 failed - 1 running" and `workflow_threads` holding "Workflow" and "TASK-9.1", a plain thread P, and a lead L with `task_threads`
- **THEN** the row of F has `workflow_progress` "1 of 4 merged - 1 failed - 1 running"
- **AND** the rows of P and L have no `workflow_progress`
- **WHEN** the desktop sends a state change whose `threads` holds F with `workflow_progress` "2 of 4 merged - 1 needs you"
- **THEN** the row of F has `workflow_progress` "2 of 4 merged - 1 needs you"
- **WHEN** the desktop sends a state change whose `threads` holds F with no `workflow_progress`
- **THEN** the row of F has no `workflow_progress`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads workflow_rows_carry_the_progress_text_and_follow_changes`
