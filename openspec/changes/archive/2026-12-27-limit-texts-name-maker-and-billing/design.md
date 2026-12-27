## Context

The SDK driver classifies every provider response in `createPlanLimitsExtension` (`packages/pi-sdk-driver/src/session-usage.ts`) and sends a `providerLimit` event with the provider, the model id and a state. The desktop keeps one status per provider in `ProviderLimitTracker` (`apps/desktop/electron/conversation/provider-limits.ts`). `limitStatusLines` in `apps/desktop/contracts/limit-status.ts` turns statuses into lines. The sidebar strip, the notification (`notification-manager.ts`) and the phone projection (`phone-projection.ts`) all use these lines. The lifecycle plugin shows its own status line warning in `plugins/lifecycle/extensions/usage-warning.ts`.

The bridge rebuilds the `anthropic-ratelimit-unified-*` headers. The built-in `anthropic` provider gets the same headers from the API. So the classification and the plan readings already work for built-in threads. Only the texts and the tests are bridge-shaped.

## Goals / Non-Goals

**Goals:**
- Limit lines name maker, billing type and model display name.
- The lifecycle warning names maker and model display name.
- The limit tests run on built-in provider responses.

**Non-Goals:**
- Changing how responses are classified (`classifyProviderResponse`, `classifyBilling`).
- The plan-limit hover card.
- Resuming threads after a reset (TASK-502.7).
- Removing `claude-bridge` from the label maps (TASK-470.11).
- Rust core or iOS code changes, or a protocol version change. The lines are plain strings to them.

## Decisions

### 1. The report carries the model name and the billing type

Add to `packages/session-driver/src/types.ts`:

```ts
export type LimitBilling = "plan" | "apiKey";
```

Export it from `packages/session-driver/src/index.ts`. `ProviderLimitEvent` gets two fields:

```ts
/** pi's model display name, or the model id when the name is empty. */
readonly modelName: string;
/** Anthropic and OpenAI providers only. */
readonly billing?: LimitBilling;
```

`ProviderLimitReport` in `session-usage.ts` gets the same two fields. `model` stays the model id.

In `createPlanLimitsExtension`, the report is built as:

```ts
{
  provider,
  model: context.model?.id ?? "",
  modelName: context.model?.name || context.model?.id || "",
  ...billingField,
  ...classified,
}
```

### 2. Where the billing type comes from

A new exported function in `session-usage.ts`:

```ts
export function limitBilling(
  provider: string,
  verdict: BillingVerdict | undefined,
  planSignIn: boolean,
): LimitBilling | undefined
```

The caller passes the `classifyBilling` verdict, or `undefined` when the provider is not in `BILLED_PROVIDERS`.

Rules, in order:
1. `claude-bridge` -> `"plan"`. The bridge only runs on a Claude plan.
2. A provider not in `BILLED_PROVIDERS` (`anthropic`, `openai`, `openai-codex`) -> `undefined`.
3. The verdict: `plan` or `extra_usage` -> `"plan"`; `api_key` -> `"apiKey"`.
4. Otherwise (`refused` or `unknown`, so the response does not say) -> `planSignIn ? "plan" : "apiKey"`.

The extension passes `planSignIn = context.model ? context.modelRegistry.isUsingOAuth(context.model) : false`. For `anthropic`, `openai` and `openai-codex`, pi's OAuth sign-ins are all subscriptions (`isSubscription: true` in pi-ai's `auth/oauth/anthropic.js`, `openai-chatgpt.js` and `openai-codex.js`). So OAuth here means plan. `ModelRegistry` has no `isUsingSubscription`, and the extension context has no `modelRuntime`. See Spikes.

`classifyBilling` is called once per response and its verdict is used both for `onResponseBilling` (as today) and for rule 3. Do not call it twice.

### 3. One status per provider, with the billing type on the status

The tracker keeps one status per provider id, as today. `anthropic` on a plan and `anthropic` on an API key share the id. This is safe: pi's `auth.json` holds one credential per provider, so all threads of one provider use the same sign-in at one time. The billing type is a field of the status, not part of its key.

`ProviderLimitStatus` in `limit-status.ts` becomes:

```ts
export interface ProviderLimitStatus {
  readonly provider: string;
  readonly kind: "refused" | "extraUsage";
  readonly billing?: LimitBilling;
  readonly resetsAt?: Timestamp;
  readonly modelName?: string;
  readonly stoppedThreads: number;
}
```

`model` is renamed to `modelName` and holds the display name. In `ProviderLimitTracker`, `ProviderEntry` gets `billing?` and renames `model` to `modelName`. A new status takes both from its event. A later event of the same kind replaces `billing`, `modelName` (and `resetsAt` for refused, as today) when they differ, and publishes once. Notifications fire only when a status starts, as today.

### 4. Texts

In `limit-status.ts`:

```ts
export function providerMaker(provider: string): string
// "anthropic", "claude-bridge" -> "Anthropic"; "openai", "openai-codex" -> "OpenAI"; else provider

export function providerLimitLabel(provider: string, billing?: LimitBilling): string
// maker, then " plan" for "plan", " API key" for "apiKey", nothing when undefined
```

- Refused line: title `<providerLimitLabel(provider, billing)> limit reached`. Detail unchanged.
- Extra-usage line: title `<providerMaker(provider)> extra usage is billed`. Detail `Model: <modelName>. Responses cost money beyond your plan.`, without the `Model: ...` part when there is no model name (as today).
- Order: refused first, then extra usage, each sorted by title with `localeCompare` (as today, the label decided the order).

Examples: "Anthropic plan limit reached", "OpenAI plan limit reached" (openai-codex), "OpenAI API key limit reached" (openai), "my-provider limit reached".

The notification and the phone banner take the line's title and detail, so they change with no code of their own.

### 5. Lifecycle warning

In `plugins/lifecycle/extensions/usage-warning.ts`, replace `WARNING_TEXT` with:

```ts
function warningText(model: { provider: string; id: string; name?: string } | undefined): string
```

It returns `WARNING: <maker> extra usage is being billed (<name or id>)`, with the same maker rule as decision 4, and `WARNING: extra usage is being billed` when there is no model. The plugin keeps its own small maker map: it stays independent of the driver and the desktop, like `readUsage`. The fake mode (`PI_LIFECYCLE_FAKE_EXTRA_USAGE=1`) uses the same text.

### 6. Tests move to built-in providers

- `limit-status-text.spec.ts`, `limit-status.spec.ts` and `usage-warning.test.ts` use `anthropic`, `openai-codex` and `openai` instead of `claude-bridge`, with `modelName` "Claude Opus 5.5". One `claude-bridge` status stays in the text test to prove it reads as Anthropic plan.
- `phone-view.spec.ts`, `extensions.spec.ts`, `ios-app.spec.ts` and `DesktopE2ETests.swift` assert old texts. They get the new texts, with no change to their scenario text, except the simulator scenario whose title text changes.
- A new driver test drives `createPlanLimitsExtension` with built-in Anthropic plan responses and checks the reports and the readings. This is acceptance criterion 1.

## Spikes

Run in the scratch folder, against pi-coding-agent 1.8.0 in the primary checkout's `node_modules`.

1. `ModelRuntime.create` with an `auth.json` of `{"anthropic":{"type":"oauth",...},"openai":{"type":"api_key",...}}`, then `new ModelRegistry(runtime)`. Result: `isUsingOAuth({provider:"anthropic"})` true, `isUsingSubscription("anthropic")` true; `openai` false and false; `openai-codex` (no credential) false and false. So `isUsingOAuth` gives the plan sign-in for these providers.
2. Read `dist/core/extensions/runner.js` and `types.d.ts`: the context of `after_provider_response` has `modelRegistry` and `model`. `ModelRegistry` exposes `isUsingOAuth(model)` but not `isUsingSubscription`.
3. Read pi-ai `BaseModel`: `name: string` is required. `||` covers an empty name.
4. `auth.json` is a map keyed by provider id, one credential each. This supports decision 3.
5. `localeCompare` order of the new titles: "Anthropic plan limit reached", "my-provider limit reached", "OpenAI API key limit reached", "OpenAI plan limit reached".

## Review bar

The checks prove:
- The driver reports model name and billing type for built-in Anthropic and OpenAI responses, with the response first and the sign-in as fallback, and the plan readings of a built-in Anthropic plan thread.
- The tracker carries billing and model name into the strip, and the notification uses the line text.
- The exact line texts for every billing case and for other providers.
- The lifecycle warning text.
- The iOS banner reads the new title on a real simulator (production lane).

They leave out (accepted risk):
- A real network response from Anthropic or OpenAI. The driver test feeds the extension the headers those APIs send.
- A real end-to-end built-in `anthropic` thread in Electron. The core tests emit the `providerLimit` events the driver test proves.
- Visual layout of the strip and banner. No layout changes.

## Risks / Trade-offs

- If a user changes sign-in for a provider while a status holds, the status shows the billing of its newest event. Acceptable: the next response updates it.
- `claude-bridge` and `anthropic` can both show "Anthropic plan limit reached" at once. Acceptable until TASK-470.11.
