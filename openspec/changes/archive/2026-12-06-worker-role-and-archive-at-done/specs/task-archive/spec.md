## MODIFIED Requirements

### Requirement: A finished task offers to be archived

The lifecycle plugin SHALL, when a lead thread's run settles without being stopped while its task is at the Done stage, show a question card in that thread asking "Task done. Archive this thread?" with the options "Archive task" and "Keep open". The plugin SHALL raise the card itself, without the lead being instructed to ask, and SHALL NOT keep the run going while the card is open.

#### Scenario: Card after the lead's turn at Done

- **WHEN** the user sends a message to a lead thread in a task worktree whose task is at Done, and the lead's reply finishes
- **THEN** a question card "Task done. Archive this thread?" with the buttons "Archive task" and "Keep open" is shown above the lead's message box, the lead's row shows the waiting mark, and the send button reads "Send message", not "Stop run"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "a finished task's lead offers to archive the task"`
