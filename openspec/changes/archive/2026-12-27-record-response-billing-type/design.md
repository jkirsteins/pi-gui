## Context

Backlog task TASK-470.2, a subtask of epic TASK-470. TASK-470.1 proved, from live responses, which headers tell plan, extra usage and API key apart. Its rules live in `scripts/plan-billing.mjs` (`classifyBilling`) and its tests in `scripts/plan-billing.test.mjs`.

Today:

- `createPlanLimitsExtension` in `packages/pi-sdk-driver/src/session-usage.ts` listens to pi's `after_provider_response` event. It feeds the app-wide limit strip (`classifyProviderResponse`, Anthropic only, `providerLimit` events) and the plan limit readings. Both stay as they are.
- `readSessionUsage` builds `SessionUsageSnapshot`. Its `subscription` flag comes from `session.modelRuntime.isUsingSubscription(provider)`: a guess from the sign-in.
- The context meter card (`apps/desktop/src/features/conversation/context-meter.tsx`) and the task summary (`costText` in `apps/desktop/src/features/task-summary/task-summary-model.ts`) both show "Subscription" when that flag is set.
- pi fires `after_provider_response` from each API's `onResponse` call. `anthropic-messages`, `openai-responses` and `openai-codex-responses` (SSE path only) call it. The Codex WebSocket path never calls it. pi's default transport is `auto`, which tries WebSocket first, and pi-gui never sets a transport. So ChatGPT Plus/Pro threads report no headers today.

## Goals / Non-Goals

**Goals:** the confirmed understanding of TASK-470.2: a billing type per thread from the latest response, a "Billed to" row, a Cost row that follows it, and Codex responses that report headers.

**Non-Goals:**

- An always-visible billing label in the composer (TASK-470.4 places billing next to the model).
- Writing billing types to session files (TASK-470.6 or a usage history).
- Stopping a run on a billing mismatch (TASK-470.5).
- Any change to the limit strip, plan limit readings or extra usage warnings.
- Billing for other providers: OpenRouter, custom endpoints, `kimi-coding`, and `claude-bridge` (it talks to the Claude Code SDK, not to Anthropic over HTTP, so pi sees no response headers).
- Sending the billing type to the phone app.

## Decisions

### 1. One classifier, owned by the driver

Move `classifyAnthropic`, `classifyOpenAI`, `normalize` and `classifyBilling` from `scripts/plan-billing.mjs` to a new file `packages/pi-sdk-driver/src/response-billing.ts`, as TypeScript, with the same rules line for line.

```ts
export type BillingClass = "plan" | "extra_usage" | "api_key" | "refused" | "unknown";
export interface BillingVerdict {
  readonly billing: BillingClass;
  readonly why: string;
}
export function classifyBilling(
  provider: string,
  status: number,
  headers: Readonly<Record<string, string>> | undefined,
): BillingVerdict;
```

The file has no imports and uses only erasable TypeScript syntax (no enums, no namespaces, no parameter properties). `scripts/plan-billing.mjs` then does:

```js
import { classifyBilling } from "../packages/pi-sdk-driver/src/response-billing.ts";
export { classifyBilling };
```

and deletes its own copy. Node strips the types when it loads the file. This keeps `scripts/plan-billing.test.mjs` running inside `pnpm test:guards`, which runs before any package build. The existing `plan-billing-proof` scenarios (ten Anthropic cases, ten OpenAI cases, each outcome, including no signal) now test the shared code. So this change adds no second classifier test.

Why not the other way round: the driver compiles with `rootDir: src` and cannot import from `scripts/`. Why not a port: two copies of the rules drift.

### 2. The thread keeps its latest billing type in memory

- New type in `packages/session-driver/src/usage.ts`:

  ```ts
  /** How the provider billed a response, from its own headers. */
  export type ResponseBilling = "plan" | "extra_usage" | "api_key" | "unknown";
  ```

  and a new optional field on `SessionUsageSnapshot`:

  ```ts
  /** Billing of the latest response; present only for anthropic, openai and openai-codex. */
  readonly billing?: ResponseBilling;
  ```

- `createPlanLimitsExtension` gets one new option, `onResponseBilling(sessionRef, provider, billing: ResponseBilling)`. In its `after_provider_response` handler, when `provider` is one of `anthropic`, `openai`, `openai-codex`, it calls `classifyBilling(provider, event.status, event.headers)`. When the result is `refused` it does nothing. Otherwise it calls `onResponseBilling` with the result. The existing limit and reading code in the handler is not changed.
- `ManagedSessionRecord` in `session-supervisor.ts` gets `responseBilling?: { provider: string; billing: ResponseBilling }`. The callback in `baseCreateOptions` sets it on the record. Nothing persists it.
- `readSessionUsage(session, planLimits, responseBilling)` adds `billing` when `session.model.provider` is one of the three providers. The value is `responseBilling.billing` when `responseBilling.provider` equals the current provider, and `"unknown"` otherwise. So a fresh record (a new thread or an app restart) and a switch to another billed provider both show unknown until the next reply. A switch to any other provider drops the field.
- The usage snapshot is already read at turn boundaries (`refreshUsage`). A turn's response arrives before its turn ends, so no new refresh point is needed.

The one list of billed providers lives in `response-billing.ts`:

```ts
export const BILLED_PROVIDERS: ReadonlySet<string> = new Set(["anthropic", "openai", "openai-codex"]);
```

### 3. Codex uses SSE in pi-gui sessions

New file `packages/pi-sdk-driver/src/compat/pi-sse-transport.ts`:

```ts
/** Codex reports response headers only over SSE; pi's default transport tries WebSocket first. */
export function useSseTransport(session: AgentSession): void {
  session.agent.transport = "sse";
}
```

`rebindRuntimeSession` in `session-supervisor.ts` calls it on every session it binds, next to `installStepEnd`. Every pi-gui session passes through there (open, create, fork, new session, switch).

Scope: pi reads `transport` only in the `openai-codex-responses` API (checked with grep over `@earendil-works/pi-ai` 1.8.0 `dist`: the only reader of `options.transport` is `api/openai-codex-responses.js`; `simple-options.js` only forwards it). So setting it on every session changes only Codex requests. It does not write `settings.json`, so the pi CLI and the user's global setting keep their transport. A custom provider that uses the `openai-codex-responses` API also gets SSE; that is the same API and also needs headers.

Cost: SSE loses Codex WebSocket connection reuse and its cached-context deltas (`previous_response_id`). Requests send the full context each turn. The confirmed understanding lists a latency check as a backlog suggestion.

### 4. One text helper for Cost and Billed to

New file `apps/desktop/src/features/conversation/usage-billing.ts`:

```ts
export function billedToText(billing: ResponseBilling): string;
export function costText(usage: SessionUsageSnapshot): string;
```

| `billing`     | Billed to                       | Cost                  |
| ------------- | ------------------------------- | --------------------- |
| `plan`        | `Plan`                          | `Included in plan`    |
| `extra_usage` | `Extra usage`                   | `Extra usage`         |
| `api_key`     | `API key`                       | `$` + `totals.cost` with 2 decimals |
| `unknown`     | `Unknown until the next reply`  | `Unknown`             |
| absent        | no row                          | today's rule: `Subscription` when `subscription`, else the dollar amount |

- The context meter card adds a `Billed to` row as the first row of "This thread" when `usage.billing` is present. Its Cost row uses `costText(usage)`.
- The task summary's `costText` keeps `"Unknown"` for missing usage and otherwise calls the shared `costText`. It follows the billing type too, so the two places never disagree. Its "Subscription" text for other providers stays.
- `subscription` stays on the snapshot. It still drives the Cost row when `billing` is absent.

### 5. Tests

- Driver: new file `packages/pi-sdk-driver/test/response-billing.test.mts`. It copies the session setup of `session-usage.test.mts` (`runOneTurn`): a temp agent dir, `models.json` with a `scripted` model under provider ids `anthropic`, `openai-codex` and `usage-test`, `apiKey: "LOCAL_TEST_CANARY"`, fetch mocked to throw, `retry: { enabled: false }` in `settings.json`. A scripted `streamFunction` records `options.transport`, then calls `await options.onResponse?.({ status, headers }, model)` with recorded headers from `scripts/plan-billing.test.mjs`, then returns a reply (or an error reply for HTTP 429).
- Desktop card: new file `apps/desktop/tests/core/context-meter-billing.spec.ts`. It follows `context-meter-plan-limits.spec.ts`: emit a `sessionUpdated` event with a `usage` snapshot through `emitTestSessionEvent`, hover `.context-meter__ring`, read `.context-meter__card`.
- Task summary: `apps/desktop/tests/unit/task-summary-model.spec.ts`, which already tests the model.

## Spikes

All spikes ran outside the worktree in `/tmp/spike-470-2`, against the primary checkout's `node_modules` (`@earendil-works/pi-coding-agent` 1.8.0, `pi-ai` 1.8.0).

1. **Codex transport (`spike.mjs`).** A real pi session (`createAgentSession`) on a `models.json` model with `api: "openai-codex-responses"`, a fake JWT key, `fetch` mocked to return an SSE body with `x-codex-*` headers, `globalThis.WebSocket` replaced by a class that counts and throws, and an extension that records `after_provider_response`.
   - Default (`auto`): one WebSocket attempt. The headers were seen only because the throwing WebSocket made pi fall back to SSE. With a working WebSocket, pi's code shows no `onResponse` call on that path.
   - `session.agent.transport = "sse"`: 0 WebSocket attempts, 1 fetch, `after_provider_response` saw `x-codex-plan-type: pro`. `settingsManager.getTransport()` stayed `auto` before and after.
   - Set before `setModel`, then two prompts: transport stayed `sse`, 2 fetches, 2 events, 0 WebSocket attempts. pi does not reset `agent.transport` (no other assignment in `pi-coding-agent/dist`).
2. **Script imports driver TypeScript (`scripts/use.mjs` -> `pkg/src/billing.ts`).** A `.mjs` file imported a self-contained `.ts` file with type annotations. It worked on Node v26.4.0 (local) and v22.24.0 (`npx node@22`; CI uses `node-version: 22`).
3. **Provider ids in a test `models.json` (`ids.mjs`).** `ModelRuntime` accepted `scripted` models under `anthropic`, `openai` and `openai-codex` with an API key, and `hasConfiguredAuth` was true for each. So driver tests can run on the real provider ids without network.
4. **Who calls `onResponse`.** grep over `pi-ai/dist/api`: `anthropic-messages.js`, `openai-responses.js` and `openai-codex-responses.js` (SSE path) call it. So API-key OpenAI and Anthropic threads already report headers.

## Review bar

The checks prove:

- the driver records the latest response's billing type per thread, keeps it on a refused response, reports unknown before a reply and after a switch to another billed provider, and omits it for other providers;
- pi-gui sessions pass `transport: "sse"` to the stream function, and the user's `settings.json` transport is not changed;
- the context meter card shows the "Billed to" row and the Cost text for each billing type, and keeps today's Cost row when the field is absent;
- the task summary Cost text follows the billing type;
- the classification rules, through the existing `plan-billing-proof` tests that now run against the shared file.

They leave out, as accepted risk:

- a live Codex request over SSE in the app (needs a ChatGPT sign-in; the spike shows pi's SSE path calls `onResponse`, and the driver test shows the session asks for SSE);
- Codex turn latency over SSE compared with WebSocket;
- the card's layout and styling beyond its text.

## Risks / Trade-offs

- SSE for Codex is slower to start each turn and sends the full context. Accepted by the user; backlog suggestion to measure it.
- If a later pi version reads `transport` in another API, pi-gui forces SSE there too. Mitigation: `compat/pi-sse-transport.ts` is in the compat folder that tracks pi changes.
- The script now depends on Node type stripping. Node 22.18 and later strip types by default; CI resolves `node-version: 22` to the latest 22.x.

## Review fix round 1

- Decision 2 changes: the stored billing also keeps its session id. `readSessionUsage` uses it only when the session id and the provider both match the current session, so a session started from a thread with `ctx.newSession()` shows unknown until it gets a reply.
- Decision 4 changes: the billing and cost text moves to the shared Rust core (`crates/pi-client-core/src/usage.rs`, through `pi-client-wasm` and `apps/desktop/contracts/client-core.ts`). `apps/desktop/AGENTS.md` keeps client logic out of the window's TypeScript. `usage-billing.ts` is deleted. The table is unchanged.
- Codex now feeds the app-wide limit strip and the plan limit readings, because its responses report headers over SSE. Neither one's rules change. `provider-limit-status` already specifies Codex entries.
- The plan is in `tasks.md`, section "Review fix round 1".
