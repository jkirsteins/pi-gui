## ADDED Requirements

### Requirement: The thread list hides a task's workers and helpers

The core's thread list SHALL leave out every thread whose summary has `task_lead`. Other threads SHALL be listed as before. A task lead's row SHALL show the running mark when the lead itself or any thread of its `task_threads` runs, unless the lead needs the user.

#### Scenario: Only leads and other threads are listed, and a lead shows a running worker

- **WHEN** the desktop sends a snapshot with project P1 holding, in order, a lead L (idle, `task_threads` L idle, D idle, I running), a designer D and an implementer I (both with `task_lead` L), a thread P and a child thread C of P (neither with task fields); then a change that adds a helper H with `task_lead` L and appends H to L's `task_threads`; then a change that makes every pill of L idle
- **THEN** after the snapshot P1's rows are L, P and C, in that order, and L's row has the running mark and status idle
- **AND** after the first change the rows are still L, P and C
- **AND** after the second change L's row has no mark
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads only_leads_and_other_threads_are_listed`

### Requirement: An open task thread shows the lead's pill row

The open thread's view SHALL have `pills`: the `task_threads` of its task's lead, in the sent order, with label, the existing status mark rule applied to each pill's `status` and `needs_you`, and the open thread's pill selected. The lead's summary SHALL be the open thread's own when it has `task_threads`, or the summary named by its `task_lead`. `pills` SHALL be empty when there is no such summary. A pill SHALL open its thread with `OpenThread`.

#### Scenario: The lead and a worker show the same pills with their own pill selected

- **WHEN** the desktop sends a snapshot with lead L (`task_threads`: L "Lead" idle; D "Designer" idle needing the user; I "Implementer" running; H "Check docs" idle), D, I and H with `task_lead` L, and a thread P without task fields
- **AND** the user opens L, then a change gives L's `task_threads` a new pill R "Reviewer" after I, then the user opens D with `OpenThread`, then the user opens P
- **THEN** with L open, the pills are "Lead", "Designer", "Implementer", "Check docs" in that order, only "Lead" is selected, and the marks are none, waiting, running and none
- **AND** after the change the pills are "Lead", "Designer", "Implementer", "Reviewer", "Check docs"
- **AND** opening D sends `subscribe` for D, and the view shows D with the same five pills and only "Designer" selected
- **AND** with P open the pills are empty
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_and_worker_show_the_same_pills`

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
