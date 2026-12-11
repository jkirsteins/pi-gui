## ADDED Requirements

### Requirement: The notice is a thread message from the worker

The app SHALL deliver the notice as a thread message of kind run-ended, with the worker as its sender and the run's status recorded. Its content SHALL start with the origin header with the worker's project, `<workspaceId>:<sessionId>` id and title. The notice text that follows SHALL be the same as before.

Why: the parent's model and the timeline must see the notice as coming from the worker's side, not from the user, and the timeline draws it as a collapsed row.

#### Scenario: The notice starts with the worker's origin header

- **WHEN** a parent thread's model calls `create_child_thread`, the parent's turn ends, and the child's run then ends with the plain reply "Header reply 6H" without calling `send_message_to_thread`
- **THEN** the model server receives a request for the parent session whose last user message is the notice, starts with `[Message from project "<project>" in thread "<child workspaceId>:<child sessionId>" titled "<child title>"]`, a blank line and `[Worker run ended]`, and contains "Header reply 6H"
- **AND** the parent's timeline shows the notice as a row whose `thread-message-preview` reads "Run ended: completed"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "the notice starts with the worker's origin header"`

## MODIFIED Requirements

### Requirement: A parent is told when a run it started ends unreported

When a child thread's run ends, and that run was started by its parent (the brief from `create_child_thread`, or a message the parent sent to that child with `send_message_to_thread`), and the child sent no `send_message_to_thread` message to its parent since the parent's request, the app SHALL deliver one notice to the parent. The notice SHALL name the child's title and the child thread id that `list_threads` shows, the run's status, and the child's final reply text.

#### Scenario: An idle parent is told and starts a run

- **WHEN** a parent thread calls `create_child_thread`, the parent's turn ends, and the child's run ends with the plain reply "Child final reply 7Q" without calling `send_message_to_thread`
- **THEN** within 10 seconds the parent's transcript holds exactly one notice, a thread message from the worker that contains the child's title, its child thread id, `Status: completed` and "Child final reply 7Q"
- **AND** the parent starts a run on it with no user input: the model server receives a request for the parent session whose last user message is that notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "an idle parent is told when its worker finishes without reporting"`

#### Scenario: A follow-up run the parent started gets its own notice

- **WHEN** after the first notice the parent calls `send_message_to_thread` to the same, now idle, child, and the child's next run ends with the plain reply "Second reply 3K" without reporting
- **THEN** the parent's transcript holds exactly two notices, and the second contains "Second reply 3K"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a follow-up run the parent started gets its own notice"`

#### Scenario: A follow-up sent in answer to the worker's report gets a notice

- **WHEN** a child's run calls `send_message_to_thread` to its idle parent with "Report R1", the parent's run started by that report calls `send_message_to_thread` to the child with "Fix F2 please", and the child's next run ends with the plain reply "Fixed F2 reply" without reporting
- **THEN** the parent's transcript holds exactly one notice, and it contains "Fixed F2 reply"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a follow-up sent in answer to the worker's report gets a notice"`
