## ADDED Requirements

### Requirement: A gate call uses the role table's gate model and effort

Each independent check SHALL call the model in the role table's gate entry. It SHALL send that entry's effort in the `reasoning` option, which the Claude bridge reads.

#### Scenario: A gate call carries the gate model and its effort

- **WHEN** `set_stage` moves a task from design to build
- **THEN** the model registry gets exactly one call, for provider `claude-bridge` and model `claude-sonnet-5-6`, with the option `reasoning` set to `low`
