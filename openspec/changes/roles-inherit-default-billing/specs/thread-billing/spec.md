## MODIFIED Requirements

### Requirement: A thread's billing type has a default and is kept

When a thread sends to `anthropic`, `openai` or `openai-codex` with no billing type for that provider, the system SHALL set one: `api` for `openai`, `api` for `anthropic` without a plan sign-in, otherwise `plan`. `CreateSessionOptions.billing` or a pick with a billing type SHALL set it instead. The system SHALL keep it across reopen and credential changes. Only a send to another provider SHALL set it again by the rule, and never in a lifecycle role thread.

#### Scenario: A thread's billing type follows the plan sign-in at its first send and then stays

- **WHEN** pi-gui holds the `anthropic` API key `sk-ant-api03-TESTKEY1111` and `auth.json` holds the `openai-codex` plan sign-in throughout, `auth.json` holds the `anthropic` plan sign-in and thread A sends its first message on `anthropic`, the plan sign-in is removed and thread B sends its first message on `anthropic`, the plan sign-in is saved again, both threads are closed and opened again and send once more, and then thread B's model is set to `openai-codex/gpt-5.6-luna` and it sends
- **THEN** thread A's requests carry the plan access token
- **AND** thread B's `anthropic` requests carry the API key, also after the plan sign-in is back
- **AND** thread B's `openai-codex` request carries the `openai-codex` plan access token

#### Scenario: A thread on openai defaults to the API key although a ChatGPT sign-in is stored

- **WHEN** `auth.json` holds an OAuth sign-in for `openai`, pi-gui holds the `openai` API key `sk-proj-TESTKEY2222`, and a thread with no billing type sends its first message on `openai` to a local fake server
- **THEN** the request carries `Authorization: Bearer sk-proj-TESTKEY2222` and not the OAuth access token

### Requirement: Default in a running thread uses the saved billing type

A running thread that the user sets back to the default model SHALL use the default's saved billing type. A lifecycle role thread SHALL keep the billing type it has.

#### Scenario: Default in a running thread uses the saved billing type

- **WHEN** the default model is `anthropic/claude-haiku-4-5` saved with billing `api`, `anthropic` has a plan and an API key, and Default is worked out for a thread outside the lifecycle, for a lead that bills to `plan`, and for a lead with no stored billing type
- **THEN** the first gets `anthropic/claude-haiku-4-5` with billing `api`, the second gets `anthropic/claude-opus-5-6` with billing `plan`, and the third gets `anthropic/claude-opus-5-6` with billing `api`

## ADDED Requirements

### Requirement: A lifecycle role thread inherits the default's billing type

A thread that starts as a lifecycle lead or worker SHALL take the billing type of the default model, unless the user picked a model for it on the New thread screen. This is the saved type, else the type the default rule gives the default model. When the default model has no billing type, the default rule for the role's provider SHALL apply. The thread SHALL start on the first model of its role that has a credential for that billing type, else on the default model.

#### Scenario: A lead and its worker bill to the default's API key

- **WHEN** the desktop app runs with an `anthropic` plan sign-in, a saved Anthropic API key, the default model `Anthropic - Haiku 4.5 (latest) - API key`, a project with OpenSpec and a local fake Anthropic server, the user starts a Lifecycle thread without a pick, and the lead starts a worker with the brief `Role: implementer | Task: x`
- **THEN** the lead's requests are for `claude-opus-5-6` and the worker's are for `claude-sonnet-5-6`, and each carries `x-api-key` with the saved key and no plan token
- **AND** the model button reads `Default - API key` in both threads

#### Scenario: A picked lead keeps its billing type and its worker takes the default's

- **WHEN** in the same setup the user picks `Anthropic - Haiku 4.5 (latest) - Plan` on the New thread screen, starts a Lifecycle thread, the lead starts a worker with the brief `Role: implementer | Task: x`, and the user then sends again in the lead
- **THEN** each request of the lead is for `claude-haiku-4-5` and carries the plan token and no `x-api-key`, and its model button reads `Anthropic - Haiku 4.5 (latest) - Plan`
- **AND** each request of the worker is for `claude-sonnet-5-6` and carries `x-api-key` with the saved key and no plan token, and its model button reads `Default - API key`

#### Scenario: A role thread without the default's credential sends nothing

- **WHEN** in the same setup the user removes the API key, so that neither the lead's model nor the default model has a credential for `api`, and starts a Lifecycle thread without a pick
- **THEN** the app shows `This thread bills to an API key, but no Anthropic API key is set. Add one under Settings > Providers.`, and the fake server receives no request

#### Scenario: The start model follows the inherited billing type

- **WHEN** the start of a role thread is worked out, with a plan and an API key on `anthropic` and a plan on `openai-codex` unless said otherwise
- **THEN** with an `anthropic` default saved with `extra_usage`, a lead starts on `anthropic/claude-opus-5-6` and a reviewer on `openai-codex/gpt-6.2-sol`, both with `extra_usage`
- **AND** with an `anthropic` default saved with `api`, a reviewer starts on `anthropic/claude-opus-5-6` with `api`
- **AND** with an `openai` default, an `openai` API key and no saved billing type, a lead starts on `anthropic/claude-opus-5-6` with `api`; without the Anthropic API key it starts on the `openai` default with `api`
- **AND** with a default model of a provider that has no billing types, a lead starts on `anthropic/claude-opus-5-6` with `plan`

### Requirement: A lifecycle role thread keeps its billing type

Once a thread has a lifecycle role and a billing type, the system SHALL NOT change that billing type: not for a pick on the desktop or the phone, not for Default, and not when an extension switches the provider. The system SHALL refuse a pick of a model with another billing type or with none, and SHALL say why. The pickers, `/model`, the command palette and the phone SHALL offer such a thread only models with its own billing type. Threads without a lifecycle role SHALL work as before.

#### Scenario: No route changes a role thread's billing type

- **WHEN** plans and API keys are ready, a thread with a saved lifecycle role bills `openai` to `api`, an extension switches it to `anthropic/claude-opus-5-6` and calls `anthropic/claude-sonnet-5-6` through its model registry, as the gate check does, and the thread sends twice to a local fake server
- **THEN** each `anthropic` request carries `x-api-key`, and the thread's config names billing `api` from the first run on
- **WHEN** that thread is closed and opened again and gets a pick of an `anthropic` model with billing `plan`, then one of an `openai-codex` model with billing `api`, then one of a local model without a billing type, and then one of another `anthropic` model without a billing type
- **THEN** the first and the third pick fail with `This thread bills to an API key. A lifecycle thread keeps its billing type. Pick a model under API key, or start a new thread.`, the second fails with `openai-codex models cannot bill to an API key.`, and after these three the thread's model and billing type are unchanged
- **AND** the fourth is set with billing `api`
- **AND** a thread without a lifecycle role takes the pick of the `anthropic` model with billing `plan`

#### Scenario: The lists offer only the thread's own billing type

- **WHEN** the model choices of the picker and the command palette, the options of `/model` and the phone's model list are built with a plan and an API key on `anthropic`, an API key on `openai`, a plan on `openai-codex` and a local provider, for a thread locked to `api`, one locked to `extra_usage`, one locked to `plan`, and for a thread that bills to `api` without a lock
- **THEN** the first gets only `Anthropic - API key` and `OpenAI - API key`, the second gets only `Anthropic - Extra usage` and `OpenAI - Extra usage`, the third gets only `Anthropic - Plan` and `OpenAI - Plan`, and the fourth gets every group and the local model

#### Scenario: Default keeps a lead's billing type after the default changed

- **WHEN** a lead was started in the desktop app on the API key default, the user then makes `Anthropic - Haiku 4.5 (latest) - Plan` the default model, quits and starts the app again, picks `Anthropic - Haiku 4.5 (latest) - API key` in the lead, chooses Default there, and sends
- **THEN** the lead's open model picker shows `Anthropic - API key` and no `Anthropic - Plan` group
- **AND** after Default the model button reads `Default - API key`, and the request is for `claude-opus-5-6` and carries `x-api-key` and no plan token
