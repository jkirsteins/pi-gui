# thread-auto-title Specification

## Purpose

Gives every new thread that starts with a prompt a short generated title, by choosing a model that can actually write it, and keeps the guidance for how titles are written in one versioned place.

## Requirements

### Requirement: The thread's own model writes the title when it is usable

The title generator SHALL send the title request to the thread's selected model when that model is known to the title generator and its provider has credentials, and SHALL NOT contact any fallback model in that case.

#### Scenario: A usable selected model is used without fallback

- **WHEN** a title is generated for a thread whose selected model is known to the title generator and has credentials, and a fallback model also has credentials
- **THEN** the title request goes to the selected model
- **AND** no request goes to any fallback model
- **AND** the generated title is returned

#### Scenario: A selected model whose credentials come from the environment is used

- **WHEN** a title is generated for a thread whose selected model's provider has credentials that pi accepts but that are not an API key in `auth.json` (for example `amazon-bedrock` with `AWS_PROFILE` set), and a fallback model also has credentials
- **THEN** the selected model is treated as usable and no request goes to any fallback model

### Requirement: A fallback model writes the title when the thread's model is not usable

When the thread's selected model is unknown to the title generator (for example a model from an extension-registered provider) or its provider has no credentials, or no model is selected, the title generator SHALL use the first model with credentials from this ordered list: `anthropic/claude-haiku-5-5`, `openai/gpt-5.4-mini`, `google/gemini-flash-latest`, `github-copilot/claude-haiku-5.5`.

#### Scenario: An extension-provider model falls back to the first fallback model

- **WHEN** a title is generated for a thread whose selected model is `claude-bridge/claude-opus-5-5`, which the title generator does not know, and `anthropic/claude-haiku-5-5` has credentials
- **THEN** the title request goes to `anthropic/claude-haiku-5-5`
- **AND** the generated title is returned

#### Scenario: Fallback models without credentials are skipped

- **WHEN** a title is generated for a thread whose selected model is unknown, and of the fallback models only `openai/gpt-5.4-mini` has credentials
- **THEN** the title request goes to `openai/gpt-5.4-mini`
- **AND** the generated title is returned

#### Scenario: A known selected model without credentials falls back

- **WHEN** a title is generated for a thread whose selected model is known to the title generator but its provider has no credentials, and `anthropic/claude-haiku-5-5` has credentials
- **THEN** the title request goes to `anthropic/claude-haiku-5-5`
- **AND** the generated title is returned

### Requirement: No usable model leaves the placeholder and logs the reason

When neither the selected model nor any fallback model is usable, the title generator SHALL return no title without throwing, SHALL NOT send any model request, and SHALL log exactly one warning that says no usable title model was found and names the selected model.

#### Scenario: No usable model returns no title and logs the reason

- **WHEN** a title is generated for a thread whose selected model is unknown and no fallback model has credentials
- **THEN** the generator resolves to no title and does not throw
- **AND** no model request is sent
- **AND** exactly one warning is logged that contains "no usable title model" and the selected model as `<provider>/<modelId>`

### Requirement: Title guidance lives in one versioned prompt file

The system prompt and the per-request instruction used for title generation SHALL be defined only in `packages/pi-sdk-driver/src/thread-title-prompt.ts`, and every title request SHALL use them as defined there.

#### Scenario: The title request uses the guidance from the prompt file

- **WHEN** a title is generated for a first prompt
- **THEN** the system prompt of the title request equals the system prompt exported by `thread-title-prompt`
- **AND** the user message of the title request contains the instruction text exported by `thread-title-prompt` and the first prompt

### Requirement: The desktop app titles extension-provider threads

In the desktop app, a new thread started with a prompt on a model from an extension-registered provider SHALL show a generated title in the sidebar and the thread header in place of "New thread", and when no usable title model exists it SHALL keep "New thread" without showing an error.

#### Scenario: An extension-provider thread gets a title in the app

- **WHEN** in the desktop app a new thread is started with a prompt on a model from an extension-registered provider, and a fallback model has credentials
- **THEN** the thread header and the sidebar row show the title written by the fallback model
- **AND** no sidebar row for that thread shows "New thread"

#### Scenario: Without a usable title model the app keeps the placeholder

- **WHEN** in the desktop app a new thread is started with a prompt on a model from an extension-registered provider, and no fallback model has credentials
- **THEN** the thread's first message still gets its reply
- **AND** the thread header still shows "New thread"
- **AND** no error banner is shown

### Requirement: A thread started during a running refresh keeps its generated title

When the desktop app prunes per-session state after a state refresh, it SHALL keep the state of every session the app created after that refresh read its session list. A new thread started with a prompt while a refresh is running SHALL get its generated title.

#### Scenario: A thread started during the held startup refresh gets its generated title

- **WHEN** the desktop app's startup refresh is held after it read its session list
- **AND** a new local thread is started with a prompt, and its pending auto-title exists
- **AND** the startup refresh is then released and the title generator returns "Stale prune title"
- **THEN** the thread header shows "Stale prune title"
- **AND** no sidebar row shows "New thread"
