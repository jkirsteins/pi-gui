## MODIFIED Requirements

### Requirement: A gate call uses the role table's gate model and effort

Each independent check SHALL call the model in the role table's gate entry. It SHALL send that entry's effort in the `reasoning` option. The call SHALL use the billing type of the lead's thread. With no credential for that type, the gate SHALL fail without a model call, and the failure SHALL say what is missing.

#### Scenario: A gate call carries the gate model and its effort

- **WHEN** `set_stage` moves a task from design to build
- **THEN** the model registry gets exactly one call, for provider `anthropic` and model `claude-sonnet-5-6`, with the option `reasoning` set to `low`

#### Scenario: A gate without the sign-in fails and says so

- **WHEN** a lead in a thread with the stored billing type `plan` calls `set_stage` from design to build, and the model registry knows `anthropic/claude-sonnet-5-6` but has no credential for it
- **THEN** the task stays at design, the model registry gets no call, and the result contains `This thread bills to your Claude Pro/Max plan, but you are not signed in to it. Sign in under Settings > Providers.`
