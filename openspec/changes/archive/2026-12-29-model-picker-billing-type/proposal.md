## Why

Users think "Anthropic, Opus 5.5, plan, medium". Today the picker shows internal ids such as `claude-bridge:claude-opus-5-5`, and nobody can choose how a thread is billed. TASK-470.3 gave each thread a billing type, but no UI to change it. This change is backlog task TASK-470.4, part of epic TASK-470.

## What Changes

- The model picker groups Anthropic and OpenAI models by maker and billing type: `Anthropic - Plan`, `Anthropic - API key`, `OpenAI - Plan`, `OpenAI - API key`. One click sets the model and the billing type together.
- A group shows only when its credential works. A plan needs a plan sign-in. An API key group needs an API key.
- `OpenAI - Plan` uses only the ChatGPT Plus/Pro sign-in. "Sign in with ChatGPT" on pi's `openai` provider never counts as a plan, because its billing is not proven (TASK-470.14). A thread on `openai` now defaults to the API key. A thread that already uses that sign-in is stopped: its next send is refused with a notice, until the user picks a model again.
- The button under the composer reads, for example, `Anthropic - Opus 5.5 - Plan`. The effort keeps its own button next to it.
- The choice belongs to the thread. It survives an app restart. The New thread screen has the same picker and passes the billing type when it creates the thread.
- Each Claude model has one line under `Anthropic - Plan`. It uses pi's `anthropic` provider when there is a plan sign-in. It uses the Claude bridge only when there is no plan sign-in and the bridge works. A thread that already runs on the bridge stays on it.
- A thread whose credential is gone keeps its choice and shows a notice. It never switches by itself.
- The same names appear in `/model`, the "Model set to" message, `/status`, the command palette, the model notices and Settings > Models. The phone's model lists get the names too.

Not in this change: extra usage (TASK-470.5), user-chosen default billing (TASK-470.7), moving saved bridge threads to pi's own provider (TASK-470.10), plan billing for "Sign in with ChatGPT" (TASK-470.14), a billing choice on the phone, other providers' names, the sign-in flows and the lifecycle role models.

## Capabilities

### New Capabilities

- `model-picker`: which models and billing types the pickers offer, how a model is named, and what one pick changes.

### Modified Capabilities

- `thread-billing`: a model pick can set the thread's billing type. The default on `openai` is always the API key. No thread sends with an OAuth sign-in on `openai`.
- `bundled-claude-bridge`: the picker shows bridge models under `Anthropic - Plan`, without the bridge's id, and only while Claude Code is signed in.

## Impact

- `packages/session-driver`: shared billing names, `billing` on the model selection, on the session config and on provider records.
- `packages/pi-sdk-driver`: `setSessionModel`, the session config and provider records.
- `apps/desktop`: `contracts/model-options.ts`, the picker, New thread, slash commands, command palette, model notices, Settings > Models, the set-model IPC call, the Claude Code check and the phone's model lists.
- No new dependency. No change to a file format, to the phone protocol or to the iOS app.
