## MODIFIED Requirements

### Requirement: A fallback model writes the title when the thread's model is not usable

A thread whose maker has a billing pick SHALL get its title by the `thread-billing` requirement "Small requests use the credential of the billing pick". For any other thread, when its model is unknown to the title generator or has no credentials, or no model is selected, the title generator SHALL use the first model with credentials from this ordered list: `anthropic/claude-haiku-5-5`, `openai/gpt-5.4-mini`, `google/gemini-flash-latest`, `github-copilot/claude-haiku-5.5`.

#### Scenario: An extension-provider model falls back to the first fallback model

- **WHEN** a title is generated for a thread whose selected model is `ext-bridge/ext-model`, which the title generator does not know, and `anthropic/claude-haiku-5-5` has credentials
- **THEN** the title request goes to `anthropic/claude-haiku-5-5`
- **AND** the generated title is returned

#### Scenario: Fallback models without credentials are skipped

- **WHEN** a title is generated for a thread whose selected model is `ext-bridge/ext-model`, which is unknown, and of the fallback models only `openai/gpt-5.4-mini` has credentials
- **THEN** the title request goes to `openai/gpt-5.4-mini`
- **AND** the generated title is returned

#### Scenario: A known selected model without credentials falls back

- **WHEN** a title is generated for a thread whose selected model is `local-selected/local-model`, which is known to the title generator but has no credentials, and `anthropic/claude-haiku-5-5` has credentials
- **THEN** the title request goes to `anthropic/claude-haiku-5-5`
- **AND** the generated title is returned
