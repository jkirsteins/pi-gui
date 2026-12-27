# provider-api-keys Specification

## Purpose

TBD - created by archiving change plan-and-api-key-credentials. Update Purpose after archive.

## Requirements

### Requirement: Anthropic and OpenAI API keys live only in secure storage

The system SHALL store the API keys of the providers `anthropic` and `openai` only in the file `provider-api-keys` in the app's user data folder, encrypted with Electron `safeStorage`. It SHALL never write such a key in plain text to any file, never print it to the app's output or logs, and never send it to the renderer. It SHALL send the keys to runtime processes only inside the runtime config message, never in an environment variable or in the runtime's start config.

#### Scenario: A saved API key is in no file, log or window state

- **WHEN** the user saves the Anthropic API key `sk-ant-api03-CANARY-7f3a9c41` and the OpenAI API key `sk-proj-CANARY-5be2d810` in Settings, a thread sends a message, and the app quits
- **THEN** no file under the app's user data folder or the pi agent folder contains either key or the text `CANARY`
- **AND** no line the app printed to stdout or stderr contains `CANARY`
- **AND** the window's HTML and the window's app state contain no `CANARY` after each save
- **AND** the file `provider-api-keys` exists in the user data folder
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/provider-api-keys.spec.ts -g "a saved API key is in no file, log or window state"`

#### Scenario: An API key in pi's auth file moves to secure storage at start

- **WHEN** the app starts with an `auth.json` that holds `anthropic: { type: "api_key", key: "sk-ant-api03-MOVEDKEY-a1b2" }`, `openai: { type: "api_key", key: "sk-proj-MOVEDKEY-c3d4" }`, `groq: { type: "api_key", key: "gsk-KEEPKEY-e5f6" }` and `xai: { type: "api_key", key: "!echo cmd-key" }`
- **THEN** after start `auth.json` has no `anthropic` and no `openai` entry, and keeps the `groq` and `xai` entries unchanged
- **AND** Settings shows the Anthropic row with `API key ending in a1b2` and the OpenAI row with `API key ending in c3d4`
- **AND** no file under the user data folder or the agent folder contains `MOVEDKEY`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/provider-api-keys.spec.ts -g "an API key in pi's auth file moves to secure storage at start"`

### Requirement: Settings adds, replaces and removes the Anthropic and OpenAI API keys

The Settings page Providers SHALL let the user add, replace and remove the API key of `anthropic` and of `openai`. A provider row with a saved key SHALL show `API key ending in <last 4 characters>` and SHALL never show more of the key. The API key dialog SHALL open with an empty input. The system SHALL send the runtime snapshot to the renderer with only the last 4 characters of each key, in the provider record field `apiKeyLast4`.

#### Scenario: Settings adds, replaces and removes both keys and shows only the last 4 characters

- **WHEN** the user opens Settings > Providers with no saved keys, sets the Anthropic key `sk-ant-api03-FIRSTKEY-1234`, then opens the dialog again and saves `sk-ant-api03-SECONDKEY-5678`, sets the OpenAI key `sk-proj-OPENAIKEY-9012`, and then removes the Anthropic key
- **THEN** after the first save the Anthropic row shows `API key ending in 1234`, and after the replace it shows `API key ending in 5678`
- **AND** the OpenAI row shows `API key ending in 9012`
- **AND** the dialog's input is empty each time it opens
- **AND** after the remove the Anthropic row shows no `API key ending in`, offers `Set API key`, and the OpenAI row still shows `API key ending in 9012`
- **AND** at no point does the window's text contain `FIRSTKEY`, `SECONDKEY` or `OPENAIKEY` outside the dialog's input while the user types
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/provider-api-keys.spec.ts -g "settings adds, replaces and removes both keys and shows only the last 4 characters"`

#### Scenario: A key changed in Settings is what API threads send with, without a restart

- **WHEN** the app runs with no provider env vars, `models.json` pointing `anthropic` at a local fake server, and `auth.json` holding no `anthropic` entry, and the user saves the Anthropic key `sk-ant-api03-LIVEKEY-aaaa` in Settings and sends a message in a new thread on `anthropic/claude-haiku-4-5`, then replaces the key with `sk-ant-api03-LIVEKEY-bbbb` and sends again in the same thread, then removes the key in Settings and sends a third time
- **THEN** the fake server's first request carries `x-api-key: sk-ant-api03-LIVEKEY-aaaa`
- **AND** its second request carries `x-api-key: sk-ant-api03-LIVEKEY-bbbb`
- **AND** after the remove the composer shows `No models available` and does not send the third message, and the fake server receives no request for it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/provider-api-keys.spec.ts -g "a key changed in Settings is what API threads send with, without a restart"`

### Requirement: The plan sign-in and the API key of a provider are kept side by side

Saving, replacing or removing an `anthropic` or `openai` API key SHALL leave that provider's entry in `auth.json` unchanged. Signing out of the plan of `anthropic` or `openai` SHALL leave that provider's API key in secure storage. A provider row with both SHALL show the plan sign-in state and `API key ending in <last 4 characters>`, and SHALL offer both `Logout` and `Manage`.

#### Scenario: Saving and removing a key keeps the plan sign-in, and signing out keeps the key

- **WHEN** the app starts with an `auth.json` that holds an `anthropic` OAuth sign-in, the user saves the Anthropic key `sk-ant-api03-SIDEKEY-4321` in Settings, removes it, saves it again, and then clicks `Logout` on the Anthropic row
- **THEN** after each save and after the remove, the `anthropic` entry of `auth.json` is byte for byte the seeded OAuth entry
- **AND** after the first save the Anthropic row shows `OAuth` and `API key ending in 4321`, with the buttons `Logout` and `Manage`
- **AND** after `Logout`, `auth.json` has no `anthropic` entry and the Anthropic row still shows `API key ending in 4321`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/provider-api-keys.spec.ts -g "saving and removing a key keeps the plan sign-in, and signing out keeps the key"`
