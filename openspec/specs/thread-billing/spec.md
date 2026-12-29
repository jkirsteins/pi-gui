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
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "plan and API threads of the same maker send with their own credential" packages/pi-sdk-driver/test/thread-billing.test.mts`

#### Scenario: An API thread never sends with the plan sign-in

- **WHEN** `auth.json` holds the `anthropic` plan sign-in, pi-gui holds no `anthropic` API key, and an `anthropic` API thread sends once with no `ANTHROPIC_API_KEY` in the environment and once with `ANTHROPIC_API_KEY=sk-ant-api03-ENVKEY3333`
- **THEN** the first send ends with an error, and the fake server receives no request for it
- **AND** the second send's request carries `x-api-key: sk-ant-api03-ENVKEY3333`
- **AND** no request carries the plan access token
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "an API thread never sends with the plan sign-in" packages/pi-sdk-driver/test/thread-billing.test.mts`

### Requirement: A plan thread without its plan sign-in refuses to send

Before it sends a message of a `plan` thread on `anthropic` or `openai-codex`, the system SHALL check that `auth.json` holds an OAuth sign-in for that provider. When it does not, the send SHALL fail with `This thread bills to your <plan> plan, but you are not signed in to it. Sign in under Settings > Providers.` (`<plan>`: `Claude Pro/Max` or `ChatGPT Plus/Pro`), and no request SHALL go out.

#### Scenario: A plan thread without a plan sign-in sends nothing, even with an API key in the environment

- **WHEN** an `anthropic` thread has billing `plan`, `auth.json` holds no `anthropic` entry, pi-gui holds the `anthropic` API key `sk-ant-api03-TESTKEY1111`, `ANTHROPIC_API_KEY=sk-ant-api03-ENVKEY3333` is set, and the thread sends a message
- **THEN** the send fails with `This thread bills to your Claude Pro/Max plan, but you are not signed in to it. Sign in under Settings > Providers.`
- **AND** the fake server receives no request
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a plan thread without a plan sign-in sends nothing" packages/pi-sdk-driver/test/thread-billing.test.mts`

### Requirement: A thread's billing type has a default and is kept

When a thread sends to `anthropic`, `openai` or `openai-codex` with no billing type for that provider, the system SHALL set one: `api` for `openai`, `api` for `anthropic` without a plan sign-in, otherwise `plan`. `CreateSessionOptions.billing` or a model pick with a billing type SHALL set it instead. The system SHALL keep it across reopen and credential changes, and SHALL set it again by the rule only when the thread sends to another provider.

#### Scenario: A thread's billing type follows the plan sign-in at its first send and then stays

- **WHEN** pi-gui holds the `anthropic` API key `sk-ant-api03-TESTKEY1111` and `auth.json` holds the `openai-codex` plan sign-in throughout, `auth.json` holds the `anthropic` plan sign-in and thread A sends its first message on `anthropic`, the plan sign-in is removed and thread B sends its first message on `anthropic`, the plan sign-in is saved again, both threads are closed and opened again and send once more, and then thread B's model is set to `openai-codex/gpt-5.6-luna` and it sends
- **THEN** thread A's requests carry the plan access token
- **AND** thread B's `anthropic` requests carry the API key, also after the plan sign-in is back
- **AND** thread B's `openai-codex` request carries the `openai-codex` plan access token
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a thread's billing type follows the plan sign-in at its first send and then stays" packages/pi-sdk-driver/test/thread-billing.test.mts`

#### Scenario: A thread on openai defaults to the API key although a ChatGPT sign-in is stored

- **WHEN** `auth.json` holds an OAuth sign-in for `openai`, pi-gui holds the `openai` API key `sk-proj-TESTKEY2222`, and a thread with no billing type sends its first message on `openai` to a local fake server
- **THEN** the request carries `Authorization: Bearer sk-proj-TESTKEY2222` and not the OAuth access token
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a thread on openai defaults to the API key although a ChatGPT sign-in is stored" packages/pi-sdk-driver/test/thread-billing.test.mts`

### Requirement: A thread with a stored plan on openai is stopped until the user picks a model

A thread with billing `plan` stored for `openai` SHALL refuse to send, also when an `openai` API key is set, with `This thread uses "Sign in with ChatGPT", and this app cannot confirm how that is billed. Pick a model again to choose the billing.` No request SHALL go out. The thread SHALL keep its history, model and billing type until a model pick. A pick on `openai` without a billing type SHALL set `api`.

#### Scenario: A thread with a stored plan on openai sends nothing until a model is picked again

- **WHEN** `auth.json` holds an OAuth sign-in for `openai`, pi-gui holds the `openai` API key `sk-proj-TESTKEY2222`, and two `openai` threads with billing `plan` each send a message to a local fake server
- **THEN** both sends fail with the message above, the fake server receives no request, and both threads still have billing `plan`
- **AND** after `openai` with billing `api` is picked in the first thread, and an `openai` model without a billing type in the second, as the phone does, the next send of each carries `Authorization: Bearer sk-proj-TESTKEY2222`
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a thread with a stored plan on openai sends nothing until a model is picked again" packages/pi-sdk-driver/test/thread-billing.test.mts`
