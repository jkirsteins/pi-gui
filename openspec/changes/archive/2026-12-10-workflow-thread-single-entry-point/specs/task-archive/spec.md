## MODIFIED Requirements

### Requirement: The archive offer is made only where it applies

The lifecycle plugin SHALL NOT show the archive card in a worker thread, in a thread outside the task lifecycle, in the lead of an epic workflow subtask (a lead with the flag `pi-gui-workflow-lead` set), before the task is at Done, after a run the user stopped, in a thread that cannot show cards, or while the same thread already has the archive card open.

#### Scenario: Only a lead at Done is offered

- **WHEN** a run settles in a lead thread at each stage from discuss to monitor, in a worker thread at Done, in a thread whose brief could not be read, in a thread outside a task worktree, and in a lead at Done with the flag `pi-gui-workflow-lead` set to "wf-1"
- **THEN** none of them is offered the archive, and a lead thread at Done without that flag is
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "only a lead whose task is at Done is offered the archive"`

#### Scenario: Stopped run or no window

- **WHEN** a lead at Done has its run stopped by the user, or runs in a thread that cannot show cards
- **THEN** no archive offer is made
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "a stopped run or a thread without cards gets no archive offer"`

#### Scenario: One card at a time

- **WHEN** a lead at Done already has the archive card open and another of its runs settles
- **THEN** no second archive offer is made
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "no second archive offer while one is open"`
