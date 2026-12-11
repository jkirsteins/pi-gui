## 1. Rejected status

- [ ] 1.1 In `packages/pi-sdk-driver/test/session-usage.test.mts`, add the test "a rejected status marks the claimed window as reached": headers `anthropic-ratelimit-unified-status: rejected`, `-representative-claim: seven_day`, `-reset: R`, `-5h-utilization: 0.4`, `-5h-reset: R5`, no weekly utilization. Expect `[{ windowMinutes: 300, usedPercent: 40, resetsAt: R5 }, { windowMinutes: 10080, usedPercent: 100, resetsAt: R }]` (compare the 40 with a tolerance, like the existing Claude test). Also add "a rejected status without a claim gives no reading": `parsePlanLimitHeaders({ "anthropic-ratelimit-unified-status": "rejected" })` returns `[]`.
- [ ] 1.2 In `parsePlanLimitHeaders` (`packages/pi-sdk-driver/src/session-usage.ts`), apply the rejected rule from design.md ("Rejected status"). Replace the comment "Not yet checked against a live response" with a pointer to the captured headers in `plugins/lifecycle/test/usage.test.ts`. Make the test pass.

## 2. Readings of the last hour

- [ ] 2.1 Add `earlier?: { readonly usedPercent: number; readonly reportedAt: Timestamp }` to `SessionPlanLimit` in `packages/session-driver/src/usage.ts`.
- [ ] 2.2 In `session-usage.test.mts`, add the test "each limit carries the oldest reading of the last hour", with the readings from the scenario at fixed ISO times.
- [ ] 2.3 Add `recordPlanReading(history, reading)` to `session-usage.ts` as described in design.md ("Readings of the last hour"). Make the test pass.
- [ ] 2.4 In `session-supervisor.ts`, add `planReadingsByProvider` and route `onPlanLimits` through `recordPlanReading`, storing `latest` in `planLimitsByProvider`.

## 3. Recent pace

- [ ] 3.1 In `apps/desktop/tests/unit/plan-limit-estimate.spec.ts`, add "a faster recent pace sets the run-out time" (expect `runsOutAt = reportedAt + 30 min`, `resetsAt` unchanged) and "a one-point rise keeps the average pace" (expect `toEqual` the estimate of the same limit without `earlier`).
- [ ] 3.2 In `estimatePlanLimit` (`apps/desktop/src/features/conversation/plan-limit-estimate.ts`), use `max(average, recent)` as in design.md ("Recent pace in the estimate"). Update the function's doc comment. Make all unit tests in the file pass.

## 4. Refused request on the real surface

- [ ] 4.1 In `apps/desktop/tests/core/context-meter-plan-limits.spec.ts`, add "a refused request shows its plan limit as reached". Use a scripted provider in a project extension (pattern: `apps/desktop/tests/core/task-kind-chip.spec.ts`) whose `streamSimple` reads `options.onResponse`. First call: `onResponse({ status: 200, headers })` with `-status: allowed`, `-representative-claim: seven_day`, `-7d-utilization: 0.4` and `-7d-reset` 3 days ahead, then a normal reply. Second call: `onResponse({ status: 429, headers })` with the scenario's rejected headers (reset 3 hours from now), then an `error` event. Seed `settings.json` with `retry: { enabled: false }` and the scripted model as default. Send two prompts through the composer, wait for the second run to fail, hover `.context-meter__ring`, and assert the scenario's texts.
- [ ] 4.2 In `createPlanLimitsExtension`, drop the 2xx check so every response is parsed. Make the core test pass.

## 5. Wrap-up

- [ ] 5.1 Run `pnpm build:shared && node --test packages/pi-sdk-driver/test/session-usage.test.mts`, `pnpm test:desktop-unit`, the core spec file, `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm lint`, and fix what they report.
