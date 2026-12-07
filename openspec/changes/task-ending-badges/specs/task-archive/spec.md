## MODIFIED Requirements

### Requirement: A finished task offers to be archived

When a lead thread's run settles unstopped while its task is at Done, whichever way it ended (merged, completed or closed), the lifecycle plugin SHALL itself show a card in that thread asking "Task done. Archive this thread and its worker threads?" with the options "Archive task" and "Keep open", without keeping the run going. The open card SHALL NOT put the waiting mark on the lead's row. This card SHALL be the only question the user is asked when a task ends.

#### Scenario: Card after the lead's turn at Done

- **WHEN** the user sends a message to a lead thread in a task worktree whose task is at Done, and the lead's reply finishes
- **THEN** a question card "Task done. Archive this thread and its worker threads?" with the buttons "Archive task" and "Keep open" is shown above the lead's message box, the lead's row does not have `data-sidebar-indicator="waiting"`, and the send button reads "Send message", not "Stop run"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "a finished task's lead offers to archive the task"`

#### Scenario: Card after the lead's turn at Done for a closed task

- **WHEN** the user sends a message to a lead thread in a task worktree whose task state is stage done with outcome closed, and the lead's reply finishes
- **THEN** the same question card with the buttons "Archive task" and "Keep open" is shown above the lead's message box, the lead's row shows a `.session-row__stage--closed` badge reading "Closed", the row does not have `data-sidebar-indicator="waiting"`, and the send button reads "Send message"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "a closed task's lead offers to archive the task"`

#### Scenario: The offer rule counts a closed task as Done

- **WHEN** the offer rule is given a lead thread whose task state is stage done with outcome closed, once as is and once with the archive offer marked kept
- **THEN** the first is offered the archive and the second is not
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "a lead whose task was closed without merging is offered the archive"`

#### Scenario: The offer rule counts a completed task as Done

- **WHEN** the offer rule is given a lead thread whose task state is stage done with outcome completed, once as is and once with the archive offer marked kept
- **THEN** the first is offered the archive and the second is not
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "a lead whose task was completed without merging is offered the archive"`
