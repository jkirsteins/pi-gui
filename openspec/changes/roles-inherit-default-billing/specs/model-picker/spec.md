## MODIFIED Requirements

### Requirement: One pick sets the thread's model and billing type

A pick in the model picker SHALL set the model and the billing type together, for that thread only. The next request SHALL use that billing type's credential. The choice SHALL survive an app restart and SHALL win over the default rule. A pick on the New thread screen SHALL apply from the thread's first request. A lifecycle role thread SHALL take only picks with its own billing type, as `thread-billing` says.

#### Scenario: A thread started on the API key bills to the API key from its first request

- **WHEN** the desktop app runs with an `anthropic` plan sign-in in `auth.json`, a saved Anthropic API key and a local fake Anthropic server, and the user picks a model under `Anthropic - API key` on the New thread screen and starts a thread
- **THEN** the thread's first request carries `x-api-key` with the saved key and no plan token, and the thread's model button reads `Anthropic - Haiku 4.5 (latest) - API key`

#### Scenario: A thread switched to the API key stays on it after a restart

- **WHEN** in the same setup the user starts a thread without a pick and sends, then picks the same model under `Anthropic - API key` in the thread and sends, then quits and starts the app again and sends in that thread
- **THEN** the first request carries the plan token and no `x-api-key`, and the model button reads `Default - Plan` on the New thread screen and in the thread
- **AND** the second and the third request carry `x-api-key` with the saved key and no plan token, and the model button reads `Anthropic - Haiku 4.5 (latest) - API key` before and after the restart

#### Scenario: A thread on Extra usage stays on it after a restart

- **WHEN** the desktop app runs with an `anthropic` plan sign-in and a local fake Anthropic server that answers with HTTP 200 and extra usage headers, the user picks a model under `Anthropic - Extra usage` on the New thread screen, starts a thread, then quits and starts the app again and sends in that thread
- **THEN** both requests carry the plan token and no `x-api-key`, and both runs end without an error
- **AND** the thread's model button reads `Anthropic - Haiku 4.5 (latest) - Extra usage` before and after the restart

### Requirement: The model and effort pickers have a Default line

The model picker and the effort picker SHALL each have a "Default" line at the top, on New thread and in a running thread. A picker the user has not set SHALL be on Default, and its button SHALL read `Default`. The model button SHALL add the billing type, if any, as in `Default - Plan`. In a running thread, the Default line of a picker on Default SHALL also show the thread's value. With no usable default model, the New thread model button SHALL ask for a model. Each picker SHALL count alone.

#### Scenario: The user picks values and goes back to Default

- **WHEN** the desktop app runs with a scripted model server, the enabled models `scripted-test:scripted` (the default) and `scripted-test:other`, the default effort `medium` and a project without OpenSpec, and the user opens New thread
- **THEN** both buttons read `Default`, and the first line of each open list reads only `Default`
- **WHEN** the user picks `scripted-test:other`, then chooses Default in the model picker, picks the effort `low`, and starts a Local thread
- **THEN** in the thread the model button reads `Default`, its Default line shows `scripted-test:scripted`, the effort button reads `low`, and the thread shows no notice that contains `pi-gui-`
- **WHEN** the user picks `scripted-test:other` with "Switch model" in the command palette
- **THEN** the model button reads `scripted-test:other`
- **WHEN** the user chooses Default in the model picker, and then picks `scripted-test:scripted`, the model the thread already runs on
- **THEN** the model button reads `Default` after the first step and `scripted-test:scripted` after the second
- **WHEN** the user picks `scripted-test:other` in the model picker, and then chooses Default in both pickers
- **THEN** both buttons read `Default`, and the Default lines show `scripted-test:scripted` and `medium`

#### Scenario: New thread asks for a model when there is no default model

- **WHEN** the desktop app runs with enabled models and no default model, and the user opens New thread and types a prompt
- **THEN** the model button reads `Pick a model` and Start is disabled
- **WHEN** the user picks GPT-4o
- **THEN** the model button reads `OpenAI - GPT-4o - API key` and Start is enabled

### Requirement: Default gives a running thread the value pi-gui would use now

When the user chooses Default in a running thread, the system SHALL remove that picker's pick and set the value pi-gui would use now. For a lead this SHALL be the role table's lead entry, with effort `high` once its epic plan was approved. For a worker it SHALL be its role's model or fallback, and its brief's or role's effort. For any other thread it SHALL be the default settings. A lifecycle role thread SHALL keep its billing type. When every default model is refused, the pick SHALL stay.

#### Scenario: Each kind of thread has its own default

- **WHEN** the default is worked out with the default settings `anthropic/claude-haiku-4-5` and `low`, and a plan and an API key ready on `anthropic`, for: a lead; a lead that runs an epic workflow; a worker with the brief `Role: reviewer | Effort: medium | Task: x`; a worker with the brief `Role: implementer | Task: x`; a helper; a thread in a Freeform worktree; a thread in the primary checkout; and a thread in a task worktree with the lifecycle switched off
- **THEN** the lead gets `anthropic/claude-opus-5-6` and `medium`, and the workflow lead gets the same model and `high`
- **AND** the reviewer gets `openai-codex/gpt-6.2-sol`, then `anthropic/claude-opus-5-6`, and `medium`; and the implementer gets `anthropic/claude-sonnet-5-6` and `low`
- **AND** each of the other four gets `anthropic/claude-haiku-4-5` with billing `plan`, and `low`
- **WHEN** main's conversation owner, with a fake driver that refuses `openai-codex/gpt-6.2-sol`, sets the reviewer with a recorded model pick to its default model
- **THEN** the driver is asked for `openai-codex/gpt-6.2-sol` and then set to `anthropic/claude-opus-5-6`, and the thread has no model pick
- **WHEN** the same is done with a fake driver that refuses both models
- **THEN** the call fails with the driver's error and the model pick is still recorded
