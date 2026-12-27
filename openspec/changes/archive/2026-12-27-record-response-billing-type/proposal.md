## Why

pi-gui cannot say whether a thread is billed to the plan, to extra usage or to an API key. The "Subscription" text in the context meter card is a guess from how the user signed in. It is not what the provider reported, and it is wrong for extra usage. Later TASK-470 subtasks (stop on a billing mismatch, billing type in the model picker) need the real value. Backlog task: TASK-470.2.

## What Changes

- One classifier with the TASK-470.1 rules moves into the driver (`packages/pi-sdk-driver/src/response-billing.ts`). `scripts/plan-billing.mjs` re-exports it, so the proof script and the app use the same rules.
- Each thread on `anthropic`, `openai` or `openai-codex` keeps, in memory, the billing type of its latest provider response: plan, extra usage, API key or unknown. A refused response does not change it. A response with no signal is unknown.
- The usage snapshot carries that billing type as `billing`. It is absent for every other provider.
- The context meter card gets a "Billed to" row in "This thread". Its Cost row and the task summary's Cost row follow the billing type: a dollar amount only for API key.
- pi-gui sessions ask pi for the SSE transport, so ChatGPT Plus/Pro (`openai-codex`) responses report their headers. The user's pi settings are not changed.

## Capabilities

### New Capabilities

- `response-billing`: each provider response records its billing type on the thread, and the thread shows it.

### Modified Capabilities

None. The `plan-billing-proof` requirements stay true: `classifyBilling` is still exported from `scripts/plan-billing.mjs`, with the same rules and the same tests.

## Impact

- `packages/pi-sdk-driver`: new `response-billing.ts`, new `compat/pi-sse-transport.ts`, changes in `session-usage.ts` and `session-supervisor.ts`.
- `packages/session-driver/src/usage.ts`: new optional `billing` field on `SessionUsageSnapshot`.
- `scripts/plan-billing.mjs`: its local classifier is replaced by a re-export.
- `apps/desktop`: `context-meter.tsx`, `task-summary-model.ts`, and one new shared helper for the cost and billing text.
- Not changed: the app-wide limit strip (`providerLimit` events), plan limit readings, extra usage warnings, and providers other than the three above.
