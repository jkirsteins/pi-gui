## MODIFIED Requirements

### Requirement: The notice says how the run ended

The notice's status SHALL be `completed` when the run ended with a normal reply, `failed` when it ended with an error, `stopped` when its run was cancelled while the notice was still owed (a Stop on its top-level thread and `stop_child_thread` forget the notice instead, so they send none), `interrupted` when the app quit before the run ended, and `incomplete` otherwise.

#### Scenario: A failed worker run is reported as failed

- **WHEN** a child's run, started by `create_child_thread`, has made one tool call, and the model server then answers the child's next request with an HTTP 400 error
- **THEN** `create_child_thread` returned without an error, and the parent receives exactly one notice and it contains `Status: failed`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a failed worker run is reported as failed"`

#### Scenario: A stopped worker run is reported as stopped

- **WHEN** a child's run, started by `create_child_thread`, is waiting on a model server that never answers, and the window calls `setChildSupervisionLoop` with the child's `childThreadId` (its `create_child_thread` result id) and the gate `stop`
- **THEN** the parent receives exactly one notice and it contains `Status: stopped`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a stopped worker run is reported as stopped"`

#### Scenario: A worker reply cut off at the token limit is reported as incomplete

- **WHEN** a child's run, started by `create_child_thread`, has made one tool call, and the model server then answers the child's next request with the text "Cut off 2W" and `finish_reason: "length"`
- **THEN** the parent receives exactly one notice and it contains `Status: incomplete`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a worker reply cut off at the token limit is reported as incomplete"`
