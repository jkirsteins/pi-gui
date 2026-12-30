## MODIFIED Requirements

### Requirement: Extra usage shows in the status line

The system SHALL show a lasting warning in the thread's status line while responses are billed to extra usage, and SHALL remove it when responses are counted against the plan again. The warning SHALL name the maker ("Anthropic" for `anthropic` and `claude-bridge`, "OpenAI" for `openai` and `openai-codex`, else the provider id) and the model's display name, or its id when the name is empty. The lifecycle plugin SHALL raise no notice for extra usage.

#### Scenario: Warning appears without a notice

- **WHEN** a thread on provider `anthropic` with model name "Claude Opus 5.5" gets a response billed to extra usage, and then a second one
- **THEN** the status reads "WARNING: Anthropic extra usage is being billed (Claude Opus 5.5)" and stays, and no notice is raised
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "a response billed to extra usage shows a lasting warning and raises no notice"`

#### Scenario: No warning on the plan

- **WHEN** responses are counted against the plan
- **THEN** no warning and no notice is shown
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "responses counted against the plan show no warning"`

#### Scenario: Warning clears without a notice

- **WHEN** a response counted against the plan follows one billed to extra usage
- **THEN** the warning status is removed and no notice is raised
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "the warning clears when responses are counted against the plan again"`
