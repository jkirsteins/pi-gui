## ADDED Requirements

### Requirement: Small requests use the credential of the billing pick

A title, activity summary, refine or icon request with a pick on `anthropic`, `openai` or `openai-codex` SHALL use only that provider and the credential of the pick's billing type. `extra_usage` SHALL use the plan sign-in. `claude-bridge` SHALL count as `anthropic` with `plan`. The model SHALL be a small model of the same provider; the title SHALL use the pick's own model when it is usable. Without the credential, no request SHALL go out.

#### Scenario: Each small request uses the credential of its pick

- **WHEN** `auth.json` holds plan sign-ins for `anthropic` and `openai-codex`, pi-gui holds API keys for `anthropic` and `openai`, and a title, a summary, a refine and an icon pick are each requested from a local fake server for each of these picks: `anthropic/claude-haiku-4-5` with `api`, `plan`, `extra_usage` and no billing type, `claude-bridge/claude-opus-5-6`, `openai/gpt-5.4` with `api`, and `openai-codex/gpt-6-sol` with `plan`
- **THEN** each call sends exactly one HTTP request and no WebSocket request
- **AND** the `anthropic` `api` requests carry the Anthropic key in `x-api-key`; the other `anthropic` requests and the `claude-bridge` requests carry the Anthropic plan token; the `openai` requests carry the OpenAI key; the `openai-codex` requests carry the ChatGPT plan token
- **AND** the title requests ask for the pick's own model, except for `claude-bridge`, which asks for `claude-haiku-5-5`; all other requests ask for the small model of the pick's provider

#### Scenario: Without the credential of its pick a small request sends nothing

- **WHEN** the four requests are made with only the API keys set, for picks on `anthropic` with `plan` and `extra_usage`, `claude-bridge`, `openai-codex` with `plan`, and `openai` with `plan`; and then with only the plan sign-ins set, for picks on `anthropic` and `openai` with `api`
- **THEN** the fake server receives no request, and the title, summary and icon calls each return null
- **AND** each refine returns a failure with the text a send of a thread with that billing fails with, for example `This thread bills to your Claude Pro/Max plan, but you are not signed in to it. Sign in under Settings > Providers.` for `claude-bridge`

### Requirement: Each small request takes the pick the user sees

The title and the activity summary SHALL use the pick of their thread, Refine the model and billing that New thread shows, also when it is only the default, and the project icon the default model with its saved billing type.

#### Scenario: The app sends every small request with the picked billing

- **WHEN** the desktop app runs with an `anthropic` plan sign-in, a saved Anthropic API key, the default model `Anthropic - Haiku 4.5 (latest) - API key`, a project with two icon candidates and a local fake Anthropic server that answers HTTP 500, and the user opens New thread without a model pick, presses "Refine prompt", starts the thread, and its run ends
- **THEN** the server received an icon, a refine, a title and a summary request, and every request it received carries `x-api-key` with the saved key and no plan token
- **AND** after the user removes the API key and presses "Refine prompt" on New thread, the composer error banner shows `This thread bills to an API key, but no Anthropic API key is set. Add one under Settings > Providers.`, the draft is unchanged, and the server receives no new request
