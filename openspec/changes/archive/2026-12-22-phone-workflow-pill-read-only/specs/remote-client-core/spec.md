## ADDED Requirements

### Requirement: A workflow subtask shows a Workflow pill first and is read-only

When the open summary has `workflow_thread`, `pills` SHALL start with an unselected "Workflow" pill for that thread, with the mark of its own pill, or none. `read_only` SHALL have the workflow notice, the button "Chat with Workflow" and that thread as `target`, winning over `task_lead`. The composer SHALL allow nothing and the core SHALL send no command. Opening `target` SHALL show the workflow thread with its composer.

#### Scenario: A subtask lead and its worker lead back to the workflow thread and cannot send

- **WHEN** the desktop sends a snapshot with a workflow thread F (idle, `workflow_threads`: F "Workflow" idle needing the user; S1 "TASK-9.1" idle), a subtask lead S1 (idle, `workflow_thread` F, `task_threads`: S1 "Lead" idle; I1 "Implementer" idle) and its implementer I1 (idle, `task_lead` S1, `workflow_thread` F), and a subtask lead S9 (idle, `workflow_thread` X, `task_threads`: S9 "Lead" idle) where the snapshot has no thread X
- **AND** the user opens S1 and sends "Hi"; then opens I1 and sends "Hi"; then a change makes I1 running and the user steers "Use X", queues "Then Y" and stops; then a change makes S1 running, the user opens S1 and steers "Use X", queues "Then Y" and stops
- **AND** the user then opens `read_only.target` with `OpenThread`
- **THEN** with S1 open, the pill ids are F, S1, I1 with the labels "Workflow", "Lead", "Implementer", only "Lead" is selected, the "Workflow" pill has the mark `Waiting`, `selected_pill` is 1 and `first_waiting_pill` is 0
- **AND** with I1 open, the pills are the same, only "Implementer" is selected and `selected_pill` is 2
- **AND** with S1 open and with I1 open, idle and running, `read_only` has the notice "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.", the button "Chat with Workflow" and the target F, and the composer allows neither send, steer, queue nor stop
- **AND** no `command` frame is sent for any of these actions
- **AND** opening the target sends `subscribe` for F, the view shows F with no `read_only`, and its composer allows send
- **AND** when the user then opens S9, the pill ids are X, S9 with the labels "Workflow", "Lead", the "Workflow" pill has no mark, and `read_only` has the target X
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads workflow_subtask_shows_a_workflow_pill_and_is_read_only`

## MODIFIED Requirements

### Requirement: An open task thread shows the lead's pill row

The open thread's `pills` SHALL be the `task_threads` of its task's lead, in the sent order, with the mark rule applied and the open thread's pill selected. The lead's summary SHALL be the open one when it has `task_threads`, else the one named by `task_lead`. When it also has `workflow_threads`, `pills` SHALL continue with each of those whose id is not already in the row. A `workflow_thread` SHALL put its "Workflow" pill first. Otherwise `pills` SHALL be empty. A pill SHALL open its thread with `OpenThread`.

#### Scenario: The lead and a worker show the same pills with their own pill selected

- **WHEN** the desktop sends a snapshot with lead L (`task_threads`: L "Lead" idle; D "Designer" idle needing the user; I "Implementer" running; H "Check docs" idle), D, I and H with `task_lead` L, and a thread P without task fields
- **AND** the user opens L, then a change gives L's `task_threads` a new pill R "Reviewer" after I, then the user opens D with `OpenThread`, then the user opens P
- **THEN** with L open, the pills are "Lead", "Designer", "Implementer", "Check docs" in that order, only "Lead" is selected, and the marks are none, waiting, running and none
- **AND** after the change the pills are "Lead", "Designer", "Implementer", "Reviewer", "Check docs"
- **AND** opening D sends `subscribe` for D, and the view shows D with the same five pills and only "Designer" selected
- **AND** with P open the pills are empty
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_and_worker_show_the_same_pills`

#### Scenario: A lead that runs a workflow shows its own pills, then its subtask leads, in one row

- **WHEN** the desktop sends a snapshot with lead L (idle; `task_threads`: L "Lead" idle; D "Designer" idle; H "Check docs" idle needing the user; `workflow_threads`: L "Workflow" idle; S1 "TASK-9.1" idle; S2 "TASK-9.2" idle needing the user), D and H with `task_lead` L, subtask leads S1 and S2 with `workflow_thread` L, and S1 with `task_threads` S1 "Lead", I1 "Implementer", and I1 with `task_lead` S1 and `workflow_thread` L
- **AND** the user opens L, then opens D with `OpenThread`, then opens S1 with `OpenThread`
- **THEN** with L open, the pill ids are L, D, H, S1, S2 and the labels "Lead", "Designer", "Check docs", "TASK-9.1", "TASK-9.2" in that order, no pill is labelled "Workflow", only "Lead" is selected, `selected_pill` is 0, `first_waiting_pill` is 2, `last_waiting_pill` is 4, there is no `read_only`, and the composer allows send
- **AND** with D open, the view shows the same five pills, only "Designer" is selected, `selected_pill` is 1, the waiting indexes are still 2 and 4, `read_only` has the button "Chat with Lead" and the target L, and the composer allows nothing
- **AND** with S1 open, the pill ids are L, S1, I1 with the labels "Workflow", "Lead", "Implementer", only "Lead" is selected, `read_only` has the button "Chat with Workflow" and the target L, and the composer allows nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_that_runs_a_workflow_shows_both_lists_in_one_row`

### Requirement: An open workflow thread shows its subtask leads as pills

When the open summary has `workflow_threads` and no `task_threads`, the view's `pills` SHALL be that list, in the sent order, with the mark rule applied to each pill and the open thread's pill selected. A pill SHALL open its subtask lead with `OpenThread`. The workflow thread SHALL keep the normal composer.

#### Scenario: The workflow's pills open a subtask lead with its own pills

- **WHEN** the desktop sends a snapshot with a workflow thread F (idle, `workflow_threads`: F "Workflow" idle; S1 "TASK-9.1" idle with `rolled_up_running`; S2 "TASK-9.2" idle needing the user), subtask leads S1 and S2 (each with `workflow_thread` F; S1 with `task_threads` S1 "Lead", I1 "Implementer"), and I1 with `task_lead` S1 and `workflow_thread` F
- **AND** the user opens F, then opens S1 with `OpenThread`
- **THEN** with F open, the pills are "Workflow", "TASK-9.1", "TASK-9.2" in that order, only "Workflow" is selected, the marks are none, `RunningRolledUp` and `Waiting`, there is no `read_only`, and the composer allows send
- **AND** opening S1 sends `subscribe` for S1, and the view shows S1
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads workflow_pills_open_a_subtask_lead_with_its_own_pills`

### Requirement: A worker or helper is read-only and Chat with Lead returns to the lead

When the open thread's summary has `task_lead` and no `workflow_thread`, the view SHALL have `read_only` with the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary.", the button "Chat with Lead" and the lead's id as `target`. Its composer SHALL allow nothing, idle or running, and the core SHALL send no command for send, steer, queue or stop. Opening the target with `OpenThread` (the "Chat with Lead" button) SHALL show the lead with its normal composer.

#### Scenario: A worker cannot send and Chat with Lead opens the lead

- **WHEN** the desktop sends a snapshot with lead L (idle, with `task_threads`) and its implementer I (idle, `task_lead` L), and the user opens I
- **AND** the user sends "Hi"; then a change makes I running and the user steers "Use X", queues "Then Y" and stops
- **AND** the user then opens `read_only.target` with `OpenThread`
- **THEN** with I open, `read_only` has the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary.", the button "Chat with Lead" and the target L, and the composer allows neither send, steer, queue nor stop, both idle and running
- **AND** no `command` frame is sent for any of the four actions
- **AND** opening the target sends `subscribe` for L, the view shows L with no `read_only`, and its composer allows send
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads worker_is_read_only_and_chat_with_lead_opens_the_lead`
