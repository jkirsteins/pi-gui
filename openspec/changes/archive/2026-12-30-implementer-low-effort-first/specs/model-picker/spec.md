## MODIFIED Requirements

### Requirement: Default gives a running thread the value pi-gui would use now

When the user chooses Default in a running thread, the system SHALL remove that picker's pick and set the value pi-gui would use for the thread now. For a lead this SHALL be the role table's lead entry, with effort `high` once its epic plan was approved. For a worker it SHALL be its role's model or fallback, and its brief's or role's effort. For any other thread it SHALL be the default settings. When every default model is refused, the pick SHALL stay.

#### Scenario: Each kind of thread has its own default

- **WHEN** the default is worked out with the default settings `anthropic/claude-haiku-4-5` and `low`, and a plan and an API key ready on `anthropic`, for: a lead; a lead that runs an epic workflow; a worker with the brief `Role: reviewer | Effort: medium | Task: x`; a worker with the brief `Role: implementer | Task: x`; a helper; a thread in a Freeform worktree; a thread in the primary checkout; and a thread in a task worktree with the lifecycle switched off
- **THEN** the lead gets `claude-bridge/claude-opus-5-6` and `medium`, and the workflow lead gets the same model and `high`
- **AND** the reviewer gets `openai-codex/gpt-6.2-sol`, then `claude-bridge/claude-opus-5-6`, and `medium`; and the implementer gets `claude-bridge/claude-sonnet-5-6` and `low`
- **AND** each of the other four gets `anthropic/claude-haiku-4-5` with billing `plan`, and `low`
- **WHEN** main's conversation owner, with a fake driver that refuses `openai-codex/gpt-6.2-sol`, sets the reviewer with a recorded model pick to its default model
- **THEN** the driver is asked for `openai-codex/gpt-6.2-sol` and then set to `claude-bridge/claude-opus-5-6`, and the thread has no model pick
- **WHEN** the same is done with a fake driver that refuses both models
- **THEN** the call fails with the driver's error and the model pick is still recorded
