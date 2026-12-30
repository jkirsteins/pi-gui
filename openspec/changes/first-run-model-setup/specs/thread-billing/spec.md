## ADDED Requirements

### Requirement: The default model has a saved billing type

The system SHALL let the user pick the default model together with its billing type in Settings > Models and in the setup panel, and SHALL save both. A thread that starts on the default model because nobody picked a model SHALL use the saved billing type, on New thread and in child threads, scheduled tasks and phone starts. The saved billing type SHALL apply only while the default is still the model it was saved with.

#### Scenario: New threads bill to the default the user picked in Settings

- **WHEN** the desktop app runs with an `anthropic` plan sign-in, a saved Anthropic API key, the default model Haiku 4.5 and a local fake Anthropic server, and the user picks `Anthropic - Haiku 4.5 (latest) - API key` as the default model in Settings > Models, and quits and starts the app again
- **THEN** the default model in Settings > Models reads `Anthropic - Haiku 4.5 (latest) - API key`
- **AND** the first request of a thread started on the New thread screen without a pick, and of a thread made with `createSession`, each carry `x-api-key` with the saved key and no plan token

### Requirement: A default without its credential is kept and named

When the credential of the default's saved billing type is gone, a new thread SHALL keep the choice, say what is missing, and send nothing.

#### Scenario: The default's API key is gone

- **WHEN** in the same setup, with the API key default saved, the user removes the API key and sends a message from the New thread screen without a pick
- **THEN** the screen shows `This thread bills to an API key, but no Anthropic API key is set. Add one under Settings > Providers.`, and the fake server receives no request

### Requirement: A phone start bills to the type its label shows

A thread the phone starts SHALL use the billing type in the label of its model, for the default model and for a picked one.

#### Scenario: The phone starts a thread with the billing type it shows

- **WHEN** `anthropic` has a plan and an API key, `openai-codex` has a plan, and the default model is an `anthropic` model saved with billing `api`
- **THEN** the phone's New thread list labels each `anthropic` model with `API key` and each `openai-codex` model with `Plan`
- **AND** a phone start without a model, and one that picks another `anthropic` model, start with billing `api`; one that picks an `openai-codex` model starts with billing `plan`

### Requirement: Default in a running thread uses the saved billing type

A running thread that the user sets back to the default model SHALL use the default's saved billing type. The models of the lifecycle role table SHALL NOT use it.

#### Scenario: Default in a running thread uses the saved billing type

- **WHEN** the default model is `anthropic/claude-haiku-4-5` saved with billing `api`, `anthropic` has a plan and an API key, and Default is worked out for a thread outside the lifecycle and for a lead
- **THEN** the first gets `anthropic/claude-haiku-4-5` with billing `api`, and the lead gets its role table model as before
