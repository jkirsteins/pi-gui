## MODIFIED Requirements

### Requirement: A parent is told when a run it started ends unreported

When a child's run ends that its parent started (the `create_child_thread` brief or a parent's `send_message_to_thread`), and the child sent its parent no `send_message_to_thread` since that request, the app SHALL deliver one notice to the parent. It SHALL name the child's title, the child thread id that `list_threads` shows, the run's status and the child's final reply. A run that a pause ended SHALL count as ended only when its continued run ends.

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

### Requirement: One request produces at most one notice, also across restarts

The app SHALL remember across restarts which parent requests still owe a notice. A notice already delivered SHALL NOT be delivered again after a restart. A run that was still going when the app quit SHALL be reported after the next start with status `interrupted`, unless its thread is in a paused tree: then it is reported when its continued run ends.

#### Scenario: A notice is not sent again after a restart

- **WHEN** a parent has received the notice for a child's run, and the app is quit and started again with the same data
- **THEN** 5 seconds after the restart the parent's transcript still holds exactly one notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a notice is not sent again after a restart"`

#### Scenario: A run cut off by quitting is reported after restart

- **WHEN** a child's run, started by `create_child_thread`, is waiting on a model server that never answers, and the app is quit and started again with the same data
- **THEN** after the restart the parent receives exactly one notice and it contains `Status: interrupted`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a worker run cut off by quitting is reported after restart"`
