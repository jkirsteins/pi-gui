## MODIFIED Requirements

### Requirement: The pickers offer Anthropic and OpenAI models by maker and billing type

Before other providers, the pickers SHALL offer in this order: `Anthropic - Plan`, `Anthropic - Extra usage`, `Anthropic - API key`, `OpenAI - Plan`, `OpenAI - Extra usage` and `OpenAI - API key`. A group SHALL show only when its credential works, one line per model. `Anthropic - Plan` SHALL use `anthropic`, else `claude-bridge`; a thread's current model SHALL keep its own source. `Anthropic - Extra usage` SHALL use only `anthropic`. OpenAI plan and extra usage SHALL use only `openai-codex`.

#### Scenario: The offered groups and their sources follow the credentials

- **WHEN** the model choices are built for runtimes where `anthropic`, `claude-bridge`, `openai` and `openai-codex` each have two enabled models, `claude-bridge` has the same model ids as `anthropic`, and `openai-codex` has the same model ids as `openai`
- **THEN** with a plan and an API key ready on `anthropic`, the bridge ready, a plan on `openai-codex` and an API key on `openai`, the groups are `Anthropic - Plan`, `Anthropic - Extra usage`, `Anthropic - API key`, `OpenAI - Plan`, `OpenAI - Extra usage`, `OpenAI - API key`, each has two lines, and no line uses `claude-bridge`
- **AND** with no credential on `anthropic` and the bridge ready, `Anthropic - Plan` has two lines on `claude-bridge` and there is no `Anthropic - Extra usage` and no `Anthropic - API key`
- **AND** with no credential on `anthropic` and the bridge not ready, there is no Anthropic group
- **AND** with an OAuth sign-in on `openai` and no other OpenAI credential, there is no OpenAI group; with an API key on `openai` added, `OpenAI - API key` is the only OpenAI group
- **AND** with a plan on `anthropic`, the bridge ready and a current model on `claude-bridge`, `Anthropic - Plan` still has two lines, the current model's line uses `claude-bridge` and the other line uses `anthropic`, and both lines of `Anthropic - Extra usage` use `anthropic`
- **AND** with a plan on `anthropic` and models enabled only under `claude-bridge`, `Anthropic - Plan` and `Anthropic - Extra usage` have those models on `anthropic`

### Requirement: One pick sets the thread's model and billing type

A pick in the model picker SHALL set the model and the billing type together, for that thread only. The next request SHALL use that billing type's credential. The choice SHALL survive an app restart and SHALL win over the default rule. A pick on the New thread screen SHALL apply from the thread's first request.

#### Scenario: A thread started on the API key bills to the API key from its first request

- **WHEN** the desktop app runs with an `anthropic` plan sign-in in `auth.json`, a saved Anthropic API key and a local fake Anthropic server, and the user picks a model under `Anthropic - API key` on the New thread screen and starts a thread
- **THEN** the thread's first request carries `x-api-key` with the saved key and no plan token, and the thread's model button reads `Anthropic - Haiku 4.5 (latest) - API key`

#### Scenario: A thread switched to the API key stays on it after a restart

- **WHEN** in the same setup the user starts a thread without a pick and sends, then picks the same model under `Anthropic - API key` in the thread and sends, then quits and starts the app again and sends in that thread
- **THEN** the first request carries the plan token and no `x-api-key`, and the model button reads `Default`
- **AND** the second and the third request carry `x-api-key` with the saved key and no plan token, and the model button reads `Anthropic - Haiku 4.5 (latest) - API key` before and after the restart

#### Scenario: A thread on Extra usage stays on it after a restart

- **WHEN** the desktop app runs with an `anthropic` plan sign-in and a local fake Anthropic server that answers with HTTP 200 and extra usage headers, the user picks a model under `Anthropic - Extra usage` on the New thread screen, starts a thread, then quits and starts the app again and sends in that thread
- **THEN** both requests carry the plan token and no `x-api-key`, and both runs end without an error
- **AND** the thread's model button reads `Anthropic - Haiku 4.5 (latest) - Extra usage` before and after the restart
