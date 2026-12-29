# model-picker Specification

## Purpose

Which models and billing types the pickers offer, how a model is named on each surface, and what one pick changes for a thread.

## Requirements

### Requirement: The pickers offer Anthropic and OpenAI models by maker and billing type

The system SHALL offer Anthropic and OpenAI models in the groups `Anthropic - Plan`, `Anthropic - API key`, `OpenAI - Plan` and `OpenAI - API key`, in this order, before other providers. A group SHALL show only when its credential works. Each plan group SHALL have one line per model. `Anthropic - Plan` SHALL use `anthropic`, else `claude-bridge`; a thread's current model SHALL keep its own source. `OpenAI - Plan` SHALL use only `openai-codex`, never a sign-in on `openai`.

#### Scenario: The offered groups and their sources follow the credentials

- **WHEN** the model choices are built for runtimes where `anthropic`, `claude-bridge`, `openai` and `openai-codex` each have two enabled models, `claude-bridge` has the same model ids as `anthropic`, and `openai-codex` has the same model ids as `openai`
- **THEN** with a plan and an API key ready on `anthropic`, the bridge ready, a plan on `openai-codex` and an API key on `openai`, the groups are `Anthropic - Plan`, `Anthropic - API key`, `OpenAI - Plan`, `OpenAI - API key`, each has two lines, and no line uses `claude-bridge`
- **AND** with no credential on `anthropic` and the bridge ready, `Anthropic - Plan` has two lines on `claude-bridge` and there is no `Anthropic - API key`
- **AND** with no credential on `anthropic` and the bridge not ready, there is no Anthropic group
- **AND** with an OAuth sign-in on `openai` and no other OpenAI credential, there is no OpenAI group; with an API key on `openai` added, `OpenAI - API key` is the only OpenAI group
- **AND** with a plan on `anthropic`, the bridge ready and a current model on `claude-bridge`, `Anthropic - Plan` still has two lines, the current model's line uses `claude-bridge` and the other line uses `anthropic`
- **AND** with a plan on `anthropic` and models enabled only under `claude-bridge`, `Anthropic - Plan` has those models on `anthropic`
- **Verified by:** `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/model-options.spec.ts -g "the offered groups and their sources follow the credentials"`

### Requirement: One pick sets the thread's model and billing type

A pick in the model picker SHALL set the model and the billing type together, for that thread only. The next request SHALL use that billing type's credential. The choice SHALL survive an app restart and SHALL win over the default rule. A pick on the New thread screen SHALL apply from the thread's first request.

#### Scenario: A thread started on the API key bills to the API key from its first request

- **WHEN** the desktop app runs with an `anthropic` plan sign-in in `auth.json`, a saved Anthropic API key and a local fake Anthropic server, and the user picks a model under `Anthropic - API key` on the New thread screen and starts a thread
- **THEN** the thread's first request carries `x-api-key` with the saved key and no plan token, and the thread's model button reads `Anthropic - Haiku 4.5 (latest) - API key`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "a thread started on the API key bills to the API key from its first request"`

#### Scenario: A thread switched to the API key stays on it after a restart

- **WHEN** in the same setup the user starts a thread without a pick and sends, then picks the same model under `Anthropic - API key` in the thread and sends, then quits and starts the app again and sends in that thread
- **THEN** the first request carries the plan token and no `x-api-key`, and the model button reads `Anthropic - Haiku 4.5 (latest) - Plan`
- **AND** the second and the third request carry `x-api-key` with the saved key and no plan token, and the model button reads `Anthropic - Haiku 4.5 (latest) - API key` before and after the restart
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "a thread switched to the API key stays on it after a restart"`

### Requirement: A thread whose credential is gone keeps its choice and says so

When the credential of a thread's billing type is gone and other models are still offered, the composer SHALL keep the thread's model and billing type and SHALL show a notice that says what is missing and opens Settings > Providers. The system SHALL NOT switch the thread to another model or billing type.

#### Scenario: Removing the API key leaves an API key thread on its choice with a notice

- **WHEN** in the same setup a thread bills to the API key, the user removes the key in Settings > Providers, goes back to the thread and sends a message
- **THEN** the model button still reads `Anthropic - Haiku 4.5 (latest) - API key`, and the notice reads `This thread bills to an API key, but no Anthropic API key is set. Add one under Settings > Providers.`
- **AND** the picker has no `Anthropic - API key` group, and the fake server receives no request for the message
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "removing the API key leaves an API key thread on its choice with a notice"`

### Requirement: The desktop names Anthropic and OpenAI models without internal ids

The desktop SHALL name an Anthropic or OpenAI model `<maker> - <model> - <billing type>`, without the prefix `Claude ` and without `claude-bridge`, `anthropic`, `openai` or `openai-codex` as an id. This SHALL hold in the model button, `/model`, the "Model set to" message, `/status`, the command palette, the model notices and Settings > Models. Other providers SHALL keep their names.

#### Scenario: The same model name shows on every desktop surface

- **WHEN** the desktop app runs with an `anthropic` plan sign-in, a saved Anthropic API key and the default model `anthropic/claude-haiku-4-5`, and in a thread the user opens `/model`, picks Haiku 4.5 (latest) on the API key there, runs `/status`, and searches for `Haiku` in the command palette
- **THEN** `/model` and the palette list `Anthropic - Haiku 4.5 (latest) - Plan` and `Anthropic - Haiku 4.5 (latest) - API key`, the transcript shows `Model set to Anthropic - Haiku 4.5 (latest) - API key`, and the `/status` answer has `Model Anthropic - Haiku 4.5 (latest) - API key`
- **AND** in Settings > Models the default select shows `Anthropic - Haiku 4.5 (latest) - Plan`, and the model's row has the title `Haiku 4.5 (latest)` and the description `Anthropic - Plan, API key`
- **AND** after the user turns that model off there, the warning in Settings and the notice on the New thread screen name the default `Anthropic - Haiku 4.5 (latest) - Plan`
- **AND** none of these texts contains `anthropic:`, `anthropic/` or `claude-haiku`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "the same model name shows on every desktop surface"`

### Requirement: The phone's model lists use the same names without a billing choice

The model lists the desktop sends to the phone SHALL have one entry per provider and model, with the desktop's name. The billing type in the name SHALL be the thread's own when the provider stays the same and that billing type is offered, else the default. The phone SHALL send no billing type. When the phone picks a model for a thread, the desktop SHALL set the billing type that the entry's name shows.

#### Scenario: The phone gets one named entry per model

- **WHEN** a plan and an API key are ready on `anthropic`, and the phone asks for the New thread options of the project, for the model options of a thread that bills `anthropic` to the API key, and then picks another `anthropic` model for that thread; then the API key is removed, and the phone asks for that thread's model options again and picks a model
- **THEN** each list has every `anthropic` model once; the New thread labels end in ` - Plan` and the thread's labels end in ` - API key`
- **AND** the desktop sets the first picked model with billing `api`
- **AND** after the key is removed, the thread's labels end in ` - Plan`, and the desktop sets the second picked model with billing `plan`
- **Verified by:** `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-thread-model.spec.ts -g "the phone gets one named entry per model"`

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
