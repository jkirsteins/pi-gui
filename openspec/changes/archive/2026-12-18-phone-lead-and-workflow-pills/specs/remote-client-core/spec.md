## MODIFIED Requirements

### Requirement: An open task thread shows the lead's pill row

The open thread's view SHALL have `pills`: the `task_threads` of its task's lead, in the sent order, with label, the mark rule applied to each pill, and the open thread's pill selected. The lead's summary SHALL be the open thread's own when it has `task_threads`, or the summary named by its `task_lead`. When the lead's summary also has `workflow_threads`, `pills` SHALL continue after the `task_threads` with each pill of `workflow_threads`, in the sent order, whose id is not already in the row. So the lead appears once, as "Lead", and its "Workflow" pill is left out. `pills` SHALL be empty when there is no such summary. A pill SHALL open its thread with `OpenThread`.

#### Scenario: The lead and a worker show the same pills with their own pill selected

- **WHEN** the desktop sends a snapshot with lead L (`task_threads`: L "Lead" idle; D "Designer" idle needing the user; I "Implementer" running; H "Check docs" idle), D, I and H with `task_lead` L, and a thread P without task fields
- **AND** the user opens L, then a change gives L's `task_threads` a new pill R "Reviewer" after I, then the user opens D with `OpenThread`, then the user opens P
- **THEN** with L open, the pills are "Lead", "Designer", "Implementer", "Check docs" in that order, only "Lead" is selected, and the marks are none, waiting, running and none
- **AND** after the change the pills are "Lead", "Designer", "Implementer", "Reviewer", "Check docs"
- **AND** opening D sends `subscribe` for D, and the view shows D with the same five pills and only "Designer" selected
- **AND** with P open the pills are empty
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_and_worker_show_the_same_pills`

#### Scenario: A lead that runs a workflow shows its own pills, then its subtask leads, in one row

- **WHEN** the desktop sends a snapshot with lead L (idle; `task_threads`: L "Lead" idle; D "Designer" idle; H "Check docs" idle needing the user; `workflow_threads`: L "Workflow" idle; S1 "TASK-9.1" idle; S2 "TASK-9.2" idle needing the user), D and H with `task_lead` L, subtask leads S1 and S2 with `workflow_thread` L, and S1 with `task_threads` S1 "Lead", I1 "Implementer", and I1 with `task_lead` S1
- **AND** the user opens L, then opens D with `OpenThread`, then opens S1 with `OpenThread`
- **THEN** with L open, the pill ids are L, D, H, S1, S2 and the labels "Lead", "Designer", "Check docs", "TASK-9.1", "TASK-9.2" in that order, no pill is labelled "Workflow", only "Lead" is selected, `selected_pill` is 0, `first_waiting_pill` is 2, `last_waiting_pill` is 4, there is no `read_only`, and the composer allows send
- **AND** with D open, the view shows the same five pills, only "Designer" is selected, `selected_pill` is 1, the waiting indexes are still 2 and 4, `read_only` names lead L, and the composer allows nothing
- **AND** with S1 open, the pills are "Lead", "Implementer" with only "Lead" selected, there is no `read_only`, and the composer allows send
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_that_runs_a_workflow_shows_both_lists_in_one_row`

### Requirement: An open workflow thread shows its subtask leads as pills

When the open summary has `workflow_threads` and no `task_threads`, the view's `pills` SHALL be that list, in the sent order, with the mark rule applied to each pill and the open thread's pill selected. A subtask lead SHALL open with its own `task_threads` as pills. The workflow thread and a subtask lead SHALL keep the normal composer.

#### Scenario: The workflow's pills open a subtask lead with its own pills

- **WHEN** the desktop sends a snapshot with a workflow thread F (idle, `workflow_threads`: F "Workflow" idle; S1 "TASK-9.1" idle with `rolled_up_running`; S2 "TASK-9.2" idle needing the user), subtask leads S1 and S2 (each with `workflow_thread` F; S1 with `task_threads` S1 "Lead", I1 "Implementer"), and I1 with `task_lead` S1
- **AND** the user opens F, then opens S1 with `OpenThread`
- **THEN** with F open, the pills are "Workflow", "TASK-9.1", "TASK-9.2" in that order, only "Workflow" is selected, the marks are none, `RunningRolledUp` and `Waiting`, there is no `read_only`, and the composer allows send
- **AND** opening S1 sends `subscribe` for S1, and the view shows S1 with the pills "Lead", "Implementer", only "Lead" selected, no `read_only`, and a composer that allows send
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads workflow_pills_open_a_subtask_lead_with_its_own_pills`
