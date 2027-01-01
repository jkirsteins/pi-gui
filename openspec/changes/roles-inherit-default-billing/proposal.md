## Why

Lifecycle roles run through the Claude bridge, so the user cannot see or choose how that work is billed. The app now has a default billing type for new threads, but roles ignore it. The user wants a role to name only a provider and a model, wants each thread to inherit the default billing, and wants the billing shown clearly.

## What Changes

- **Roles use pi's own providers.** The lead, the designer and the reviewer's fallback run on `anthropic/claude-opus-5-6`. The implementer, the babysitter and the gate check run on `anthropic/claude-sonnet-5-6`. The reviewer stays on `openai-codex/gpt-6.2-sol`. Efforts do not change. No role names a billing type.
- **Role threads inherit the default's billing type.** With the default `Anthropic - Haiku 4.5 - API key`, the lead and all workers bill to the API key. This reverses a rule of pull request #327, which says roles ignore the saved default.
- **A role thread keeps its billing type for good.** This holds for the lead and the workers:
  - The user can change the model, but only to one with the same billing type. The desktop lists, `/model`, the command palette and the phone show only those. A local model has no billing type, so it is not offered either.
  - A model picked on the New thread screen still counts, with its billing type. The lead then keeps that type. Its workers inherit the default, not the lead's pick.
  - "Default" in a role thread takes the role's model and keeps the thread's billing type, also when the default billing has changed since.
  - To bill a role in another way, change the default model's billing and start a new thread. A Plan thread that reaches its plan limit cannot move to Extra usage.
- **A missing sign-in is said plainly.** No role moves to another billing type by itself. The message says what is missing and points to Settings > Providers.
  - The lead keeps the model it started on. If that model has no credential either, nothing is sent.
  - The reviewer tries Opus on the same billing type. With an API key default it always runs on Opus, because `openai-codex` has no API key.
  - Other workers stop.
  - The gate check fails.
- **The model button shows the billing type on Default**, for example `Default - Plan`. This holds for every thread and for the New thread screen.

Normal threads keep the billing switch in their picker.

### Not in this change

- A billing type per role, and an OpenAI reviewer on an API key.
- Moving old Claude bridge threads and settings (TASK-470.10), and removing the bridge (TASK-470.11).
- Any billing change for threads without a lifecycle role. TASK-470.17 stays open for them.

### Depends on

Pull request #327 (TASK-470.7) must be merged into `jk` first. It adds the saved billing type of the default model.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-models`: roles name pi's own providers, and a missing sign-in is named.
- `gate-runs`: the gate check uses the lead thread's billing type and fails plainly without a sign-in.
- `thread-billing`: role threads inherit the default's billing type and keep it.
- `model-picker`: the model button shows the billing type on Default.

## Impact

- `plugins/lifecycle`: `roles.json`, `extensions/lifecycle.ts`, one new source file, tests.
- `packages/session-driver` and `packages/pi-sdk-driver`: one new field in the thread's config, the lock in the model pick, and the kept type at a provider switch.
- `apps/desktop`: the role start model, Default, the model lists and the phone's list.
- `crates/pi-client-core` and `crates/pi-client-wasm`: the text of the model button.
