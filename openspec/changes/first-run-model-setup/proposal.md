## Why

A person who starts pi-gui for the first time cannot send a message until they find the right sign-in in a long provider list, and then a second page for the default model. A person with both a plan and an API key cannot say which one new threads bill to: the plan always wins.

## What Changes

- On a first start with no Anthropic or OpenAI credential and no saved default model, the New thread screen shows a setup panel in place of the message box. The user chooses Anthropic, OpenAI or both, signs in to a plan or adds an API key for each, and picks one default model with its billing type and one default effort.
- "Skip" and "Done" close the panel for good.
- pi-gui saves a billing type with the default model. Every thread that starts on the default model uses it.
- The default model list in Settings > Models has one line per model and billing type.
- The phone starts a thread with the billing type its model label shows.

Not in this change: a default per maker, extra usage as a default, other providers in the panel, checks for command-line tools (TASK-180), and the role table's models.

## Capabilities

### New Capabilities

- `model-setup`: when the setup panel shows, what it offers, and how it ends.

### Modified Capabilities

- `thread-billing`: the default model has a saved billing type that new threads use.

## Impact

- Desktop main: `app-store.ts`, `app-store-persistence.ts` (two new `ui-state.json` fields), `app-store-worktree.ts`, `thread-default.ts`, `phone-start.ts`, IPC and preload.
- Desktop window: New thread screen, Settings > Models, and parts of Settings moved into shared files.
- Contracts: `new-thread.ts`, `desktop-state.ts`, `ipc.ts`, and `RuntimeSettingsSnapshot` in `packages/session-driver`.
- An older pi-gui refuses a `ui-state.json` with fields it does not know. This is so for every new field today.
