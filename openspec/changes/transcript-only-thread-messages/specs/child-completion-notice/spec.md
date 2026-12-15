## MODIFIED Requirements

### Requirement: The notice respects the parent's state

The app SHALL deliver the notice without changing the parent's composer draft. A parent that is idle SHALL start a run on the notice. A parent that is running SHALL get the notice as a steer: pi hands it over after the parent's current tool calls finish, before its next model call. A parent that is archived SHALL get no notice and SHALL stay archived.

#### Scenario: A busy parent gets the notice after its current turn

- **WHEN** a child's run ends without reporting while its parent's run is still waiting for a delayed model reply, and that reply then arrives
- **THEN** the parent's transcript shows the parent's delayed reply followed by exactly one notice
- **AND** the model server then receives a request for the parent session whose last user message is that notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a busy parent gets the notice after its current turn"`

#### Scenario: A busy parent gets the notice before its next model call

- **WHEN** the parent's model starts a worker with `create_child_thread` and then calls `bash` with a command that waits until a gate file exists, the worker's run ends without reporting while that command still waits, and 1 second after the worker is idle the test releases the command
- **THEN** in the parent's first model request after the `bash` tool result, whose first user message is still the parent's own request, a user message that is the notice comes after the last tool message
- **AND** the parent's transcript then holds exactly one notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a busy parent gets the notice before its next model call"`

#### Scenario: The notice leaves the parent's draft alone

- **WHEN** the parent's composer holds the unsent draft "Half typed draft 9P" and a child's run ends without reporting
- **THEN** after the notice appears in the parent's transcript, the parent's composer still holds exactly "Half typed draft 9P"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "the notice leaves the parent's draft alone"`

#### Scenario: An archived parent gets no notice

- **WHEN** a parent is archived while its child's run, started by `create_child_thread`, is still running, and that run then ends without reporting
- **THEN** 5 seconds after the run ends the parent's transcript holds no notice and the parent is still archived
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "an archived parent gets no notice"`
