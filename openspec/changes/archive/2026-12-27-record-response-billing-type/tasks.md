## 1. Shared classifier

- [x] 1.1 Create `packages/pi-sdk-driver/src/response-billing.ts` as in `design.md` Decision 1: `BillingClass`, `BillingVerdict`, `classifyBilling`, and `BILLED_PROVIDERS` (Decision 2). Port `normalize`, `classifyAnthropic` and `classifyOpenAI` from `scripts/plan-billing.mjs` line for line, with types. No imports. Erasable syntax only.
- [x] 1.2 In `scripts/plan-billing.mjs`, delete `normalize`, `classifyAnthropic`, `classifyOpenAI` and `classifyBilling`. Add `import { classifyBilling } from "../packages/pi-sdk-driver/src/response-billing.ts";` and `export { classifyBilling };`. `runProof` keeps calling `classifyBilling`.
- [x] 1.3 Run `node --test scripts/plan-billing.test.mjs` and `pnpm --filter @pi-gui/pi-sdk-driver typecheck`. Both pass with no test changed.

## 2. Billing type on the thread

- [x] 2.1 Add `ResponseBilling` and the optional `billing` field to `SessionUsageSnapshot` in `packages/session-driver/src/usage.ts` (Decision 2). Export `ResponseBilling` from the package index next to `SessionUsageSnapshot`.
- [x] 2.2 Write `packages/pi-sdk-driver/test/response-billing.test.mts` first, with the setup in `design.md` Decision 5 and three tests named exactly `the latest response decides the billing type`, `a refused response keeps the shown billing type` and `other providers carry no billing type`. Take the header sets from `scripts/plan-billing.test.mjs` (`A_PLAN`, `A_KEY`, the live Codex capture). Read the snapshot from each `runCompleted` event, and for the model switch from the latest `sessionUpdated` event after `driver.setSessionModel`. Run them and see them fail.
- [x] 2.3 In `packages/pi-sdk-driver/src/session-usage.ts`: add the `onResponseBilling` option to `createPlanLimitsExtension` and call it as in Decision 2. Add the third parameter `responseBilling: { provider: string; billing: ResponseBilling } | undefined` to `readSessionUsage` and set `billing` as in Decision 2. Do not change `classifyProviderResponse`, `parsePlanLimitHeaders` or the existing `onProviderLimit` and `onPlanLimits` calls.
- [x] 2.4 In `packages/pi-sdk-driver/src/session-supervisor.ts`: add `responseBilling?: { provider: string; billing: ResponseBilling }` to `ManagedSessionRecord`. Pass `onResponseBilling` in `baseCreateOptions`; it finds the record by `sessionKey(sessionRef)` and sets `record.responseBilling = { provider, billing }`. Pass `record.responseBilling` to `readSessionUsage` in `refreshUsage`.
- [x] 2.5 Run the three tests from 2.2 and `pnpm --filter @pi-gui/pi-sdk-driver test`. All pass. Commit and push.

## 3. SSE transport

- [x] 3.1 Add the test `a codex thread asks for sse without changing the user's setting` to `packages/pi-sdk-driver/test/response-billing.test.mts`. Its `settings.json` has `transport: "websocket"`. The scripted stream function records `options.transport`. After the turn, read `settings.json` from disk and check `transport` is still `"websocket"`. Run it and see it fail.
- [x] 3.2 Create `packages/pi-sdk-driver/src/compat/pi-sse-transport.ts` with `useSseTransport` (Decision 3). Call `useSseTransport(session)` in `rebindRuntimeSession` in `session-supervisor.ts`, right before `installStepEnd(session, ...)`.
- [x] 3.3 Run the test from 3.1 and `pnpm --filter @pi-gui/pi-sdk-driver test`. All pass. Commit and push.

## 4. Card and task summary

- [x] 4.1 Write `apps/desktop/tests/core/context-meter-billing.spec.ts` first, following `apps/desktop/tests/core/context-meter-plan-limits.spec.ts`, with two tests named exactly `the card shows the billing type and its cost` and `a thread without a billing type keeps today's cost row`. Find each row in `.context-meter__card` by its label text (`Billed to`, `Cost`) and read its `.context-meter__value`. Run them and see them fail.
- [x] 4.2 Add the test `the task summary cost follows the billing type` to `apps/desktop/tests/unit/task-summary-model.spec.ts`. Run it and see it fail.
- [x] 4.3 Create `apps/desktop/src/features/conversation/usage-billing.ts` with `billedToText` and `costText` as in the table in Decision 4.
- [x] 4.4 In `context-meter.tsx`, render `<Row label="Billed to" value={billedToText(usage.billing)} />` as the first row of "This thread" when `usage.billing` is present, and use `costText(usage)` for the Cost row.
- [x] 4.5 In `task-summary-model.ts`, keep `"Unknown"` for missing usage and otherwise return the shared `costText(usage)`. Remove the local "Subscription" branch.
- [x] 4.6 Run the three tests from 4.1 and 4.2. All pass. Commit and push.

## 5. Close

- [x] 5.1 Run `pnpm check`. It passes.
- [x] 5.2 Run every scenario's `Verified by` command in `specs/response-billing/spec.md` and the two `plan-billing-proof` classification commands. All pass.

## Review fix round 1

Review of PR #279 at 84e811c41. Findings 1, 3 and 4 are accepted. Finding 2 is refuted. The contract changes in one place: the steps of the scenario "The latest response decides the billing type" are reordered (task R1.2). Its `Verified by` command is unchanged.

- [x] R1.1 (finding 1, rule 1: reproduced; an extension's `ctx.newSession()` makes the new session show the old session's `plan`) Tie the stored billing to the session id, so a record rebound to another session reads `unknown` until that session gets a reply.
  - `packages/pi-sdk-driver/src/session-supervisor.ts`: change the `ManagedSessionRecord` field to `responseBilling?: { sessionId: string; provider: string; billing: ResponseBilling } | undefined`. In the `onResponseBilling` callback in `baseCreateOptions`, set `record.responseBilling = { sessionId: sessionRef.sessionId, provider, billing }`.
  - `packages/pi-sdk-driver/src/session-usage.ts`: change the third parameter of `readSessionUsage` to `responseBilling: { readonly sessionId: string; readonly provider: string; readonly billing: ResponseBilling } | undefined`. Set `billing` to `responseBilling.billing` only when `responseBilling?.sessionId === session.sessionManager.getSessionId()` and `responseBilling.provider === model.provider`; else `"unknown"`. Do not clear the field anywhere else.
  - Regression test in `packages/pi-sdk-driver/test/response-billing.test.mts`, named exactly `a new session started from a thread does not inherit its billing`. Give `setup` an optional `extensionFactories` argument and pass it in `createAgentSessionRuntimeImpl` as `createAgentSessionRuntimeWithNpmFallback({ ...options, tools: [], resourceLoaderOptions: { ...options.resourceLoaderOptions, extensionFactories: [...(options.resourceLoaderOptions?.extensionFactories ?? []), ...extensionFactories] } })`. The test's factory registers a command `fresh-thread` whose handler calls `await ctx.newSession()`, and records `ctx.sessionManager.getSessionId()` in a `session_start` handler. Steps: thread on `anthropic`; a turn with `A_PLAN` gives `plan`; `driver.sendUserMessage(ref, { text: "/fresh-thread" })`; then `driver.openSession({ workspaceId: ref.workspaceId, sessionId: <recorded id> })`; assert the id differs from `ref.sessionId`, and assert `snapshot.usage?.billing === "unknown"`. Close the new ref in `t.after`. Before the fix it fails with `plan` (the reviewer reproduced this); after the fix it passes.

- [x] R1.2 (finding 3, rule 3: removing the provider check in `readSessionUsage` kept the test green, because billing was already `unknown` before the model switch) Reorder the test `the latest response decides the billing type` to match the reworded scenario: unknown before a reply, `A_PLAN` -> `plan`, no headers -> `unknown`, `A_KEY` -> `api_key`, then `setSessionModel` to `openai-codex` -> `unknown`. Now the switch starts from `api_key`, so leaking the old provider's billing fails the last assertion. Prove it once: temporarily make `readSessionUsage` return `responseBilling?.billing ?? "unknown"` (the reviewer's mutation), see the test fail, then revert. Commit the spec edit in `specs/response-billing/spec.md` with this test change.

- [x] R1.3 (finding 4, rule 5: `apps/desktop/AGENTS.md` says client logic goes in `crates/pi-client-core`, never in the window's TypeScript, and says not to raise a count in `scripts/client-core-ratchet.json`; the change added a ratchet entry with 3 decisions) Move the billing and cost text into the shared Rust core. The window only shows what the core returns.
  - New file `crates/pi-client-core/src/usage.rs` with a `//!` module doc and `///` docs on every public item (the crate denies `missing_docs`). Add `pub mod usage;` to `crates/pi-client-core/src/lib.rs`.
    ```rust
    /// One row of the thread's usage card.
    #[derive(Debug, Clone, PartialEq)]
    pub struct CostRow {
        /// The row label.
        pub label: &'static str,
        /// The row value.
        pub value: String,
    }
    /// The thread's cost text.
    #[must_use]
    pub fn cost_text(billing: Option<&str>, subscription: bool, cost: f64) -> String
    /// The usage card rows after the token rows: "Billed to" when billing is known, then "Cost".
    #[must_use]
    pub fn thread_cost_rows(billing: Option<&str>, subscription: bool, cost: f64) -> Vec<CostRow>
    ```
    `cost_text`: `Some("api_key")` -> `format!("${cost:.2}")`; `Some("plan")` -> `"Included in plan"`; `Some("extra_usage")` -> `"Extra usage"`; any other `Some(_)` -> `"Unknown"`; `None` -> `"Subscription"` when `subscription`, else `format!("${cost:.2}")`.
    `thread_cost_rows`: for `Some(b)`, first a row `"Billed to"` with `"Plan"` for `plan`, `"Extra usage"` for `extra_usage`, `"API key"` for `api_key`, and `"Unknown until the next reply"` for any other value. Then always a row `"Cost"` with `cost_text(...)`. For `None`, only the `"Cost"` row.
  - `crates/pi-client-wasm/src/lib.rs`: two free functions next to `should_adopt_composer_snapshot`, with the same attributes (`#[must_use]`, and `#[allow(clippy::needless_pass_by_value, reason = "wasm-bindgen passes an optional string by value")]`):
    - `#[wasm_bindgen(js_name = usageCostText)] pub fn usage_cost_text(billing: Option<String>, subscription: bool, cost: f64) -> String`, which calls `pi_client_core::usage::cost_text(billing.as_deref(), subscription, cost)`.
    - `#[wasm_bindgen(js_name = threadCostRows)] pub fn thread_cost_rows(billing: Option<String>, subscription: bool, cost: f64) -> String`. It maps each core row into a local `#[derive(Serialize)] struct CostRowJson<'a> { label: &'a str, value: String }` and returns it through the existing `json(...)` helper.
  - `apps/desktop/contracts/client-core.ts`: import `usageCostText as coreUsageCostText` and `threadCostRows as coreThreadCostRows` from the wasm package. Export `export interface CostRow { readonly label: string; readonly value: string }`, then `export function usageCostText(usage: SessionUsageSnapshot): string { return coreUsageCostText(usage.billing, usage.subscription, usage.totals.cost); }` and `export function threadCostRows(usage: SessionUsageSnapshot): readonly CostRow[] { return parse(coreThreadCostRows(usage.billing, usage.subscription, usage.totals.cost)); }`. Add no `?`, `??`, `&&`, `||` or `if` (the file's ratchet count must stay 6).
  - `context-meter.tsx`: replace the `Billed to` line and the `Cost` row with `{threadCostRows(usage).map((row) => <Row key={row.label} label={row.label} value={row.value} />)}`. Drop the `usage-billing` import.
  - `task-summary-model.ts`: `costText` becomes `return usage ? usageCostText(usage) : "Unknown";`, importing `usageCostText` from `../../../contracts/client-core`.
  - Delete `apps/desktop/src/features/conversation/usage-billing.ts`.
  - Run `node scripts/check-client-core-owner.mjs --area ratchet --write`. Check with `git diff scripts/client-core-ratchet.json` that the only changes are: the `usage-billing.ts` entry is gone, and the `context-meter.tsx` decisions count goes down (41 -> 40). No count goes up. Then run `node scripts/check-client-core-owner.mjs` and see it pass.
  - Proof: the existing scenario checks `the card shows the billing type and its cost`, `a thread without a billing type keeps today's cost row` and `the task summary cost follows the billing type` pass after `pnpm build:client-core`. Their text and commands do not change. Unit tests already load the core (`phone-decisions.spec.ts` imports `contracts/desktop-state.ts`, which imports `client-core.ts`). Also run `cargo clippy -p pi-client-core -p pi-client-wasm --all-targets` and see it pass.

- [x] R1.4 Update the stale comment on `createPlanLimitsExtension` in `session-usage.ts`. It says Codex never reports headers. Replace it with: pi fires `after_provider_response` only on HTTP transports, and pi-gui sessions use SSE (`compat/pi-sse-transport.ts`), so Codex reports them too.

- [x] R1.5 Run every `Verified by` command in `specs/response-billing/spec.md`, `pnpm --filter @pi-gui/pi-sdk-driver test` and `pnpm check`. All pass. Commit and push.

Refuted:

- Finding 2 (Codex HTTP 429 over SSE now starts an app-wide refused status). It meets no blocking rule. Rule 2 needs a broken invariant, and none breaks. The strip's approved contract, `openspec/specs/provider-limit-status/spec.md`, says "Every provider response is classified for limits" and "A response is `refused` on HTTP 429". Its own scenario "Entries update, and clear on reset or on a served response" uses provider `openai-codex` and expects "ChatGPT limit reached". So a Codex refusal on the strip is the specified behaviour. The comment on `createPlanLimitsExtension` names the WebSocket path as the reason Codex was missing. This change does not touch `classifyProviderResponse`, `ProviderLimitTracker` or any strip rule: the strip behaves as approved for every response it gets. It now gets the Codex responses its spec already covers. A Codex 429 is a real refusal: pi's own `parseErrorResponse` in `openai-codex-responses` turns a 429 into "You have hit your ChatGPT usage limit". The next served Codex response clears the status, as for every other provider. Before this change, Codex sessions already reached this path whenever a WebSocket failure fell back to SSE (spike 1 in `design.md`), and for users with `transport: "sse"`.

## Review fix round 2

Review of PR #279 at 4794ace79. The one finding is accepted. The contract does not change: no scenario text and no `Verified by` command changes.

- [x] R2.1 (finding: Rust rounds exact half-cent costs differently from today's `toFixed(2)`; rule 1, reproduced: $0.125 shows `$0.12` instead of `$0.13` with no `billing`, which breaks "keep today's text") Keep the number formatting in JavaScript, where today's text comes from, and pass the formatted amount into the core. The core then only picks which text to show. Checked outside the worktree: `(0.125).toFixed(2)` is `0.13` and `(0.625).toFixed(2)` is `0.63`. Rust `format!("{:.2}")` gives `0.12` and `0.62`, because it rounds exact ties to even. The two agree on 0.375, 1.005, 2.675, 0.135, 0 and 1234.5.
  - `crates/pi-client-core/src/usage.rs`: replace the parameter `cost: f64` with `dollars: &str` in both `cost_text` and `thread_cost_rows`. `cost_text` returns `dollars.to_owned()` where it used `format!("${cost:.2}")` (the `Some("api_key")` arm and the last `None` arm). `thread_cost_rows` passes `dollars` on to `cost_text`. Update the doc comments: `dollars` is the cost the shell already formatted.
  - `crates/pi-client-wasm/src/lib.rs`: in `usage_cost_text` and `thread_cost_rows`, replace `cost: f64` with `dollars: &str` and pass it through.
  - `apps/desktop/contracts/client-core.ts`: add `const dollars = (usage: SessionUsageSnapshot): string => `$${usage.totals.cost.toFixed(2)}`;`. Change the two wrappers to `coreUsageCostText(usage.billing, usage.subscription, dollars(usage))` and `parse(coreThreadCostRows(usage.billing, usage.subscription, dollars(usage)))`. Add no `?`, `??`, `&&`, `||` or `if`: the ratchet count of the file stays 6.
  - Regression test: new file `apps/desktop/tests/unit/usage-cost-text.spec.ts` with one test named exactly `the cost keeps today's toFixed(2) rounding`. It imports `usageCostText` and `threadCostRows` from `../../contracts/client-core`. Build a usage snapshot as `{ cache: {}, totals: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost }, subscription: false }`, once without `billing` and once with `billing: "api_key"`. Use this table of `cost` and expected text, written as literals (not computed with `toFixed`): 0.125 -> `$0.13`, 0.625 -> `$0.63`, 0.375 -> `$0.38`, 1.005 -> `$1.00`, 2.675 -> `$2.67`, 0.135 -> `$0.14`, 0 -> `$0.00`, 1234.5 -> `$1234.50`. For each case and each snapshot, assert that `usageCostText(usage)` equals the expected text, and that the value of the row with label `Cost` in `threadCostRows(usage)` equals it too. Before the fix it fails on 0.125 and 0.625 (`$0.12`, `$0.62`). After the fix it passes. Run it with `pnpm build:client-core && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/usage-cost-text.spec.ts -g "the cost keeps today's toFixed"`.
  - Run `cargo clippy -p pi-client-core -p pi-client-wasm --all-targets` and `node scripts/check-client-core-owner.mjs`. Both pass, and `scripts/client-core-ratchet.json` does not change; if the guard reports a changed count, fix the code, not the file. Then run every `Verified by` command in `specs/response-billing/spec.md` and `pnpm check`. All pass. Commit and push.
