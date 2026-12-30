## Why

Backlog task TASK-470.5, part of epic TASK-470. A Plan thread can move to paid extra usage, or be billed in another way than the app shows, and the run goes on. The app only shows a warning or a label. The user decided that this is a bug: a thread must be billed the way the user chose, and must never move to another billing type by itself.

A stop rule alone would remove a thing that works today: to go on with extra usage on purpose. So the user must also be able to choose it.

## What Changes

- A run stops when a reply is billed in another way than the thread's billing type. The thread shows a plain message that names both types.
- A run stops when the plan limit is reached and extra usage is not available. The thread shows a plain message that says so.
- After such a stop the thread sends nothing by itself, also after a restart. Its waiting messages are kept. It goes on when the user sends again, or picks another model or billing type.
- The desktop model picker gets the groups `Anthropic - Extra usage` and `OpenAI - Extra usage`. Such a thread uses the plan sign-in. It uses the plan first and may go on with extra usage. The choice is saved with the thread.
- **BREAKING** A Plan thread that goes on with extra usage today now stops at the plan limit.

The rules apply to threads on `anthropic`, `openai` and `openai-codex`.

Not in this change: Claude bridge threads, other providers, a billing choice on the phone, the default billing type, the sign-in flows, and new settings.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `thread-billing`: a third billing type, `extra_usage`. Two new stop rules.
- `model-picker`: two new groups, and a pick of Extra usage is kept.
- `provider-limit-status`: a reply that stops a run for its billing type gives no limit report, so one event gives one notice.

## Impact

- `packages/session-driver`: the billing type, its names and the stop texts.
- `packages/pi-sdk-driver`: the credential view, the session model runtime, the queue and the plan-limits extension.
- `apps/desktop`: the picker choices, the check of the billing value from the window, the delivery of messages from other threads and schedules, and the saved queue of a stopped thread.
- No new dependency. No new setting. Old session files stay valid.
