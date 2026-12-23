## ADDED Requirements

### Requirement: The thread list hides workers, helpers and subtask leads, and tells rolled-up running from own running

The core's thread list SHALL leave out every thread whose summary has `task_lead` or `workflow_thread`. Other threads SHALL be listed as before. A row SHALL have the mark `Running` when its thread runs itself, and `RunningRolledUp` when it does not run but has `rolled_up_running`. `Waiting` SHALL win over both.

#### Scenario: Only leads, workflows and other threads are listed, with green and grey running marks

- **WHEN** the desktop sends a snapshot with project P1 holding, in order, a workflow thread F (idle, `rolled_up_running`), a subtask lead L (idle, `rolled_up_running`, `workflow_thread` F, `task_threads` L, D, I), a designer D and an implementer I (both with `task_lead` L, I running), a thread R (running), a thread P (idle, needing the user, `rolled_up_running`) and a child thread C of P (no task fields)
- **AND** then a change that adds a helper H with `task_lead` L, then a change that clears `rolled_up_running` on F and L
- **THEN** after the snapshot P1's rows are F, R, P and C, in that order
- **AND** F has the mark `RunningRolledUp` and status idle, R has `Running`, and P has `Waiting`
- **AND** after the first change the rows are still F, R, P and C
- **AND** after the second change F has no mark
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads only_leads_and_other_threads_are_listed`

### Requirement: An open task thread shows the lead's pill row

The open thread's view SHALL have `pills`: the `task_threads` of its task's lead, in the sent order, with label, the mark rule applied to each pill, and the open thread's pill selected. The lead's summary SHALL be the open thread's own when it has `task_threads`, or the summary named by its `task_lead`. `pills` SHALL be empty when there is no such summary. A pill SHALL open its thread with `OpenThread`.

#### Scenario: The lead and a worker show the same pills with their own pill selected

- **WHEN** the desktop sends a snapshot with lead L (`task_threads`: L "Lead" idle; D "Designer" idle needing the user; I "Implementer" running; H "Check docs" idle), D, I and H with `task_lead` L, and a thread P without task fields
- **AND** the user opens L, then a change gives L's `task_threads` a new pill R "Reviewer" after I, then the user opens D with `OpenThread`, then the user opens P
- **THEN** with L open, the pills are "Lead", "Designer", "Implementer", "Check docs" in that order, only "Lead" is selected, and the marks are none, waiting, running and none
- **AND** after the change the pills are "Lead", "Designer", "Implementer", "Reviewer", "Check docs"
- **AND** opening D sends `subscribe` for D, and the view shows D with the same five pills and only "Designer" selected
- **AND** with P open the pills are empty
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_and_worker_show_the_same_pills`

### Requirement: An open workflow thread shows its subtask leads as pills

When the open summary has `workflow_threads`, the view's `pills` SHALL be that list, in the sent order, with the mark rule applied to each pill and the open thread's pill selected. A subtask lead SHALL open with its own `task_threads` as pills. The workflow thread and a subtask lead SHALL keep the normal composer.

#### Scenario: The workflow's pills open a subtask lead with its own pills

- **WHEN** the desktop sends a snapshot with a workflow thread F (idle, `workflow_threads`: F "Workflow" idle; S1 "TASK-9.1" idle with `rolled_up_running`; S2 "TASK-9.2" idle needing the user), subtask leads S1 and S2 (each with `workflow_thread` F; S1 with `task_threads` S1 "Lead", I1 "Implementer"), and I1 with `task_lead` S1
- **AND** the user opens F, then opens S1 with `OpenThread`
- **THEN** with F open, the pills are "Workflow", "TASK-9.1", "TASK-9.2" in that order, only "Workflow" is selected, the marks are none, `RunningRolledUp` and `Waiting`, there is no `read_only`, and the composer allows send
- **AND** opening S1 sends `subscribe` for S1, and the view shows S1 with the pills "Lead", "Implementer", only "Lead" selected, no `read_only`, and a composer that allows send
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads workflow_pills_open_a_subtask_lead_with_its_own_pills`

### Requirement: A worker or helper is read-only and Chat with Lead returns to the lead

When the open thread's summary has `task_lead`, the view SHALL have `read_only` with the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary." and the lead's id. Its composer SHALL allow nothing, idle or running, and the core SHALL send no command for send, steer, queue or stop. Opening the lead with `OpenThread` (the "Chat with Lead" button) SHALL show the lead with its normal composer.

#### Scenario: A worker cannot send and Chat with Lead opens the lead

- **WHEN** the desktop sends a snapshot with lead L (idle, with `task_threads`) and its implementer I (idle, `task_lead` L), and the user opens I
- **AND** the user sends "Hi"; then a change makes I running and the user steers "Use X", queues "Then Y" and stops
- **AND** the user then opens `read_only.lead` with `OpenThread`
- **THEN** with I open, `read_only` has the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary." and lead L, and the composer allows neither send, steer, queue nor stop, both idle and running
- **AND** no `command` frame is sent for any of the four actions
- **AND** opening the lead sends `subscribe` for L, the view shows L with no `read_only`, and its composer allows send
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads worker_is_read_only_and_chat_with_lead_opens_the_lead`

### Requirement: The pill row names its selected and needs-you pills by index

The open thread's view SHALL give, for its `pills`: `selected_pill`, the index of the selected pill; `first_waiting_pill` and `last_waiting_pill`, the lowest and highest index of a pill with the `Waiting` mark. Each SHALL be empty when no pill matches. The shell SHALL use them to scroll the selected pill into view and to place the off-screen needs-you dots, and SHALL do only the geometry.

#### Scenario: The pill row gives the selected and needs-you pill indexes

- **WHEN** the desktop sends a snapshot with lead L (`task_threads`: L "Lead" idle; D "Designer" idle needing the user; I "Implementer" running; H1 "Check links" idle; H2 "Spell check" idle needing the user), D, I, H1 and H2 with `task_lead` L, and a thread P without task fields
- **AND** the user opens L, then opens H2, then a change makes D and H2 no longer need the user, then the user opens P
- **THEN** with L open, `selected_pill` is 0, `first_waiting_pill` is 1 and `last_waiting_pill` is 4
- **AND** with H2 open, `selected_pill` is 4 and the waiting indexes are still 1 and 4
- **AND** after the change, `selected_pill` is 4 and both waiting indexes are empty
- **AND** with P open, all three are empty
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads pill_row_gives_the_selected_and_needs_you_pill_indexes`
