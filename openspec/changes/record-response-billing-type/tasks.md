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
