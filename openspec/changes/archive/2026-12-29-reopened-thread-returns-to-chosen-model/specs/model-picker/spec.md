## MODIFIED Requirements

### Requirement: A reopened thread keeps its model

When the system reopens a thread, the thread SHALL run on the provider and model of the last model change saved in its session, also when an extension registers that provider only while the session starts, and also when a later reply in the session came from another model. In that last case the system SHALL save the model change again, so the thread's reported model is the chosen one. The system SHALL NOT continue the thread on another model that it has credentials for.

#### Scenario: A provider registered at session start

- **WHEN** a project extension registers the provider `ext-id` with the model `model-e` in its `session_start` handler, `auth.json` holds an API key for `anthropic`, a thread is created on `ext-id/model-e` and closed, and a new driver with the same agent folder and catalog opens that thread
- **THEN** the opened thread's model is `ext-id/model-e`
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a reopened thread keeps its model from a provider an extension registers at session start" packages/pi-sdk-driver/test/session-extension-provider-scope.test.mts`

#### Scenario: A reply from another model came after the choice

- **WHEN** the thread of the scenario above is closed, an assistant reply with provider `anthropic` and model `claude-opus-5-5` is added to its session file after its model change, and a new driver opens the thread
- **THEN** the opened thread's model is `ext-id/model-e`, and the snapshot of the opened thread reports provider `ext-id` and model `model-e`
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a reopened thread goes back to its chosen model after a reply from another model" packages/pi-sdk-driver/test/session-extension-provider-scope.test.mts`
