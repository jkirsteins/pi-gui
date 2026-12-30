## Why

The user wants to switch between plan billing and API billing for the same maker. Today pi keeps one credential per provider id in `~/.pi/agent/auth.json`. The Claude Pro/Max sign-in and an Anthropic API key share the slot `anthropic`, so each one replaces the other. The slot `openai` also holds either a ChatGPT sign-in or an OpenAI API key. API keys that the user sets in Settings sit in plain text in that file. This change is backlog task TASK-470.3, part of epic TASK-470.

## What Changes

- pi-gui keeps the Anthropic and OpenAI API keys in the operating system's secure storage (Electron `safeStorage`, which uses the macOS Keychain). They are never in plain text on disk, in logs or in the renderer. The plan sign-ins stay in pi's `auth.json`. So a plan sign-in and an API key for the same provider exist side by side.
- Each thread has a billing type: `plan` or `api`. It is stored in the thread's pi session file. Every request of the thread uses only the credential of that billing type. There is no fallback from one billing type to the other.
- A thread gets its billing type at its first send to an Anthropic or OpenAI model: `api` when the thread's provider is `anthropic` or `openai` and has no plan sign-in, otherwise `plan`. It keeps that billing type. It gets a new one by the same rule only when its model moves to another provider. There is no UI to change it in this change.
- A plan thread whose plan sign-in is missing refuses the send with a plain message. It does not send with an API key from the environment.
- Settings lets the user add, replace and remove the Anthropic and the OpenAI API key. The provider row shows only that a key is set and its last 4 characters. Removing the key leaves the plan sign-in. Signing out of the plan leaves the key.
- At start, pi-gui moves a literal Anthropic or OpenAI API key from `auth.json` into secure storage and removes it from the file.
- Main sends the keys to each runtime process in memory, with the existing runtime config message. A saved, replaced or removed key applies to the next request without a restart.

Not in this change: a picker to change a thread's billing type (TASK-470.4); user-chosen default billing types (TASK-470.7); extra usage as a billing type and billing mismatch detection (TASK-470.5); secure storage for other providers' keys; changes to the plan sign-in flows, to other providers or to the model picker.

## Capabilities

### New Capabilities

- `provider-api-keys`: where the Anthropic and OpenAI API keys live, how Settings adds, replaces and removes them, what Settings shows, the move out of `auth.json`, and how keys reach the runtime processes.
- `thread-billing`: the billing type of a thread, its default, and the credential each request of the thread uses.

### Modified Capabilities

None.

## Impact

- `packages/pi-sdk-driver`: a new credential store view over pi's own `auth.json` store, used by every ModelRuntime pi-gui creates; a per-session ModelRuntime; the billing type entry in the session file; a check before each send; a new provider record field `apiKeyLast4`; a new driver option `providerApiKey`.
- `packages/session-driver`: `CreateSessionOptions.billing` and `RuntimeProviderRecord.apiKeyLast4`.
- `apps/desktop/electron`: a secure key store file in the app's user data folder; the move out of `auth.json` at start; the keys in `RuntimeConfigUpdate`; new IPC `removeProviderApiKey`.
- `apps/desktop/src`: the provider row and API key dialog in Settings.
- Behaviour change: keys set in pi-gui are no longer visible to the pi command-line tool in a terminal. An API key in an environment variable keeps working for API threads.
- No new dependencies. pi's file store is loaded from pi's installed package (design Decision 2).
