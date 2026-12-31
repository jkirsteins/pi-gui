# thread-billing Specification

## Purpose

Which credential the requests of a thread use: each thread has a billing type, plan or API key, and uses only the credential of that type.

## Requirements

### Requirement: Each request of a thread uses only the credential of its billing type

The system SHALL give each thread a billing type, `plan` or `api`, stored in its pi session file. For `anthropic` and `openai-codex`, every request of a `plan` thread SHALL use only the plan sign-in from `auth.json`. No request of a thread SHALL use an OAuth sign-in for `openai`. Every request of an `api` thread SHALL use only an API key: pi-gui's saved key, else an API key entry in `auth.json`, else the environment variable. Neither SHALL use the other's credential.

#### Scenario: Plan and API threads of the same maker send with their own credential

- **WHEN** `auth.json` holds plan sign-ins for `anthropic`, `openai` and `openai-codex`, pi-gui holds the API keys `sk-ant-api03-TESTKEY1111` for `anthropic` and `sk-proj-TESTKEY2222` for `openai`, and each of these threads sends one message to a local fake server: an `anthropic` thread with billing `plan`, an `anthropic` thread with billing `api`, an `openai` thread with billing `api`, and an `openai-codex` thread with billing `plan`
- **THEN** the `anthropic` plan request carries `Authorization: Bearer` with the plan access token and no `x-api-key`
- **AND** the `anthropic` API request carries `x-api-key: sk-ant-api03-TESTKEY1111` and no `Authorization` header
- **AND** the `openai` API request carries `Authorization: Bearer sk-proj-TESTKEY2222`, and the `openai-codex` plan request carries `Authorization: Bearer` with the `openai-codex` plan access token
- **AND** after the `anthropic` API key is removed, the `anthropic` plan thread sends again with the plan access token; after the key is saved again and the `anthropic` plan sign-in is removed from `auth.json`, the `anthropic` API thread sends again with `x-api-key: sk-ant-api03-TESTKEY1111`

#### Scenario: An API thread never sends with the plan sign-in

- **WHEN** `auth.json` holds the `anthropic` plan sign-in, pi-gui holds no `anthropic` API key, and an `anthropic` API thread sends once with no `ANTHROPIC_API_KEY` in the environment and once with `ANTHROPIC_API_KEY=sk-ant-api03-ENVKEY3333`
- **THEN** the first send ends with an error, and the fake server receives no request for it
- **AND** the second send's request carries `x-api-key: sk-ant-api03-ENVKEY3333`
- **AND** no request carries the plan access token

### Requirement: A plan thread without its plan sign-in refuses to send

Before it sends a message of a `plan` thread on `anthropic` or `openai-codex`, the system SHALL check that `auth.json` holds an OAuth sign-in for that provider. When it does not, the send SHALL fail with `This thread bills to your <plan> plan, but you are not signed in to it. Sign in under Settings > Providers.` (`<plan>`: `Claude Pro/Max` or `ChatGPT Plus/Pro`), and no request SHALL go out.

#### Scenario: A plan thread without a plan sign-in sends nothing, even with an API key in the environment

- **WHEN** an `anthropic` thread has billing `plan`, `auth.json` holds no `anthropic` entry, pi-gui holds the `anthropic` API key `sk-ant-api03-TESTKEY1111`, `ANTHROPIC_API_KEY=sk-ant-api03-ENVKEY3333` is set, and the thread sends a message
- **THEN** the send fails with `This thread bills to your Claude Pro/Max plan, but you are not signed in to it. Sign in under Settings > Providers.`
- **AND** the fake server receives no request

### Requirement: A thread's billing type has a default and is kept

When a thread sends to `anthropic`, `openai` or `openai-codex` with no billing type for that provider, the system SHALL set one: `api` for `openai`, `api` for `anthropic` without a plan sign-in, otherwise `plan`. `CreateSessionOptions.billing` or a model pick with a billing type SHALL set it instead. The system SHALL keep it across reopen and credential changes, and SHALL set it again by the rule only when the thread sends to another provider.

#### Scenario: A thread's billing type follows the plan sign-in at its first send and then stays

- **WHEN** pi-gui holds the `anthropic` API key `sk-ant-api03-TESTKEY1111` and `auth.json` holds the `openai-codex` plan sign-in throughout, `auth.json` holds the `anthropic` plan sign-in and thread A sends its first message on `anthropic`, the plan sign-in is removed and thread B sends its first message on `anthropic`, the plan sign-in is saved again, both threads are closed and opened again and send once more, and then thread B's model is set to `openai-codex/gpt-5.6-luna` and it sends
- **THEN** thread A's requests carry the plan access token
- **AND** thread B's `anthropic` requests carry the API key, also after the plan sign-in is back
- **AND** thread B's `openai-codex` request carries the `openai-codex` plan access token

#### Scenario: A thread on openai defaults to the API key although a ChatGPT sign-in is stored

- **WHEN** `auth.json` holds an OAuth sign-in for `openai`, pi-gui holds the `openai` API key `sk-proj-TESTKEY2222`, and a thread with no billing type sends its first message on `openai` to a local fake server
- **THEN** the request carries `Authorization: Bearer sk-proj-TESTKEY2222` and not the OAuth access token

### Requirement: A thread with a stored plan on openai is stopped until the user picks a model

A thread with billing `plan` stored for `openai` SHALL refuse to send, also when an `openai` API key is set, with `This thread uses "Sign in with ChatGPT", and this app cannot confirm how that is billed. Pick a model again to choose the billing.` No request SHALL go out. The thread SHALL keep its history, model and billing type until a model pick. A pick on `openai` without a billing type SHALL set `api`.

#### Scenario: A thread with a stored plan on openai sends nothing until a model is picked again

- **WHEN** `auth.json` holds an OAuth sign-in for `openai`, pi-gui holds the `openai` API key `sk-proj-TESTKEY2222`, and two `openai` threads with billing `plan` each send a message to a local fake server
- **THEN** both sends fail with the message above, the fake server receives no request, and both threads still have billing `plan`
- **AND** after `openai` with billing `api` is picked in the first thread, and an `openai` model without a billing type in the second, as the phone does, the next send of each carries `Authorization: Bearer sk-proj-TESTKEY2222`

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
