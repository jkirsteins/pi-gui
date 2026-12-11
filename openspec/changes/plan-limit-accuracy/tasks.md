## 1. Rejected status

- [x] 1.1 In `packages/pi-sdk-driver/test/session-usage.test.mts`, add the test "a rejected status marks the claimed window as reached": headers `anthropic-ratelimit-unified-status: rejected`, `-representative-claim: seven_day`, `-reset: R`, `-5h-utilization: 0.4`, `-5h-reset: R5`, no weekly utilization. Expect `[{ windowMinutes: 300, usedPercent: 40, resetsAt: R5 }, { windowMinutes: 10080, usedPercent: 100, resetsAt: R }]` (compare the 40 with a tolerance, like the existing Claude test). Also add "a rejected status without a claim gives no reading": `parsePlanLimitHeaders({ "anthropic-ratelimit-unified-status": "rejected" })` returns `[]`.
- [x] 1.2 In `parsePlanLimitHeaders` (`packages/pi-sdk-driver/src/session-usage.ts`), apply the rejected rule from design.md ("Rejected status"). Replace the comment "Not yet checked against a live response" with a pointer to the captured headers in `plugins/lifecycle/test/usage.test.ts`. Make the test pass.

## 2. Readings of the last hour

- [x] 2.1 Add `earlier?: { readonly usedPercent: number; readonly reportedAt: Timestamp }` to `SessionPlanLimit` in `packages/session-driver/src/usage.ts`.
- [x] 2.2 In `session-usage.test.mts`, add the test "each limit carries the oldest reading of the last hour", with the readings from the scenario at fixed ISO times.
- [x] 2.3 Add `recordPlanReading(history, reading)` to `session-usage.ts` as described in design.md ("Readings of the last hour"). Make the test pass.
- [x] 2.4 In `session-supervisor.ts`, add `planReadingsByProvider` and route `onPlanLimits` through `recordPlanReading`, storing `latest` in `planLimitsByProvider`.

## 3. Recent pace

- [x] 3.1 In `apps/desktop/tests/unit/plan-limit-estimate.spec.ts`, add "a faster recent pace sets the run-out time" (expect `runsOutAt = reportedAt + 30 min`, `resetsAt` unchanged) and "a one-point rise keeps the average pace" (expect `toEqual` the estimate of the same limit without `earlier`).
- [x] 3.2 In `estimatePlanLimit` (`apps/desktop/src/features/conversation/plan-limit-estimate.ts`), use `max(average, recent)` as in design.md ("Recent pace in the estimate"). Update the function's doc comment. Make all unit tests in the file pass.

## 4. Refused request on the real surface

- [x] 4.1 In `apps/desktop/tests/core/context-meter-plan-limits.spec.ts`, add "a refused request shows its plan limit as reached". Use a scripted provider in a project extension (pattern: `apps/desktop/tests/core/task-kind-chip.spec.ts`) whose `streamSimple` reads `options.onResponse`. First call: `onResponse({ status: 200, headers })` with `-status: allowed`, `-representative-claim: seven_day`, `-7d-utilization: 0.4` and `-7d-reset` 3 days ahead, then a normal reply. Second call: `onResponse({ status: 429, headers })` with the scenario's rejected headers (reset 3 hours from now), then an `error` event. Seed `settings.json` with `retry: { enabled: false }` and the scripted model as default. Send two prompts through the composer, wait for the second run to fail, hover `.context-meter__ring`, and assert the scenario's texts.
- [x] 4.2 In `createPlanLimitsExtension`, drop the 2xx check so every response is parsed. Make the core test pass.

## 5. Wrap-up

- [x] 5.1 Run `pnpm build:shared && node --test packages/pi-sdk-driver/test/session-usage.test.mts`, `pnpm test:desktop-unit`, the core spec file, `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm lint`, and fix what they report.

## Review fix round 1

All five findings are accepted. No scenario text and no Verified-by command changes. Every test named below keeps its current name. Where this section differs from design.md ("Readings of the last hour"), this section wins. Every fix was tried in a scratch copy (`/tmp/plan-limit-spike/fix1`): the reviewer's `reset-repro.mjs` passes, and the two mutants from findings 4 and 5 fail the new extension-level test.

- [x] R1.1 Reset fallback and unusable reset values (findings 1 and 2), in `packages/pi-sdk-driver/src/session-usage.ts`:
  - Add a module-level function `function isoTime(ms: number): string | undefined` under `parsePlanLimitHeaders`. It builds `new Date(ms)` and returns `undefined` when `getTime()` is `NaN`, else `toISOString()`.
  - In `parsePlanLimitHeaders`, `epochSeconds` returns `isoTime(value * 1000)` instead of calling `toISOString()` directly. The Codex fallback `new Date(nowMs + resetAfter * 1000).toISOString()` becomes `isoTime(nowMs + resetAfter * 1000)`.
  - In the rejected block, replace `const resetsAt = unifiedReset ?? existing?.resetsAt;` with `const resetsAt = unifiedReset ?? epochSeconds(`anthropic-ratelimit-unified-${claimed === 300 ? "5h" : "7d"}-reset`);`. This reads the claimed window's own reset header even when the response has no utilization for that window.
  - Test, in `packages/pi-sdk-driver/test/session-usage.test.mts`: add `"a rejected claim without a usable unified reset uses the window's own reset"`. It has two cases, both with `-status: rejected`, `-representative-claim: five_hour` and `-5h-reset: 1790500000`. Case A has no other headers. Case B also has `-reset: 1e20` and `-5h-utilization: 0.99`. Both expect `[{ windowMinutes: 300, usedPercent: 100, resetsAt: new Date(1790500000 * 1000).toISOString() }]`. Today case A gives no `resetsAt`, and case B throws `RangeError: Invalid time value`.
- [x] R1.2 Recording moves into the extension (findings 4 and 5). This removes the supervisor step the reviewer mutated, so the driver can no longer publish the raw reading.
  - In `session-usage.ts`, `createPlanLimitsExtension` takes `{ readonly readings: Map<string, SessionPlanLimits[]>; readonly onPlanLimits: (limits: SessionPlanLimits) => void; readonly now?: () => number }`. After the existing `if (limits.length === 0) return;` guard, it sets `reportedAt = new Date((options.now ?? Date.now)()).toISOString()`. It calls `recordPlanReading(options.readings.get(provider) ?? [], { provider, limits, reportedAt })`, stores the returned `history` with `options.readings.set(provider, history)`, and calls `options.onPlanLimits(latest)`.
  - `recordPlanReading` is no longer exported.
  - In `session-supervisor.ts`, pass `readings: this.planReadingsByProvider`, and set `onPlanLimits` back to `(limits) => this.planLimitsByProvider.set(limits.provider, limits)`. Remove the `recordPlanReading` import.
  - Tests, in `session-usage.test.mts`, both drive the extension, not the helper. Import `createPlanLimitsExtension` instead of `recordPlanReading`. Create the extension with a fresh `readings` map, an `onPlanLimits` that pushes into a `published` array, and `now: () => nowMs`. Call the factory with a fake `pi = { on: (_event, handler) => { respond = handler; } }` (cast `as never`). Each response sets `nowMs`, then calls `handler({ type: "after_provider_response", status, headers }, { model: { provider: "anthropic" } })`.
  - Rewrite `"each limit carries the oldest reading of the last hour"`. Base time is `2026-09-24T13:00:00.000Z`. Send `-7d-utilization` `0.90`, `0.96` and `0.98` at 70, 50 and 10 minutes before base. Then at base, send `-5h-utilization: 0.10` and `-7d-utilization: 0.99`. On the last published reading, the 5-hour limit has no `earlier`. The weekly limit's `earlier.reportedAt` is 50 minutes before base, and its `earlier.usedPercent` is 96 within `1e-9`. It fails if the extension publishes the raw reading.
  - Rewrite `"a rejected status without a claim gives no reading"`. Send one allowed response with `-7d-utilization: 0.4`, then a status-429 response whose only header is `-status: rejected`. Assert that `published` still has length 1 and `readings.get("anthropic")` still has length 1. It fails if the empty-result guard is removed.
- [x] R1.3 Exact weekly row in the core test (finding 3), in `apps/desktop/tests/core/context-meter-plan-limits.spec.ts`, test `"a refused request shows its plan limit as reached"`:
  - Define `const weeklyRow = card.locator(".context-meter__row", { hasText: "of weekly limit" });`.
  - Replace both card-wide `toContainText("... of weekly limit")` checks with `expect(weeklyRow.locator("span").first()).toHaveText("40% of weekly limit")` and, inside the existing `toPass` loop, `toHaveText("100% of weekly limit", { timeout: 1_000 })`.
  - After the loop, assert `expect(weeklyRow).toHaveCount(1)` and `expect(weeklyRow.locator(".context-meter__value")).toHaveText(/^resets in (2 hr 59|3 hr 0) min$/)`. Remove the card-wide reset check. Keep the "Limit reached" and "At this pace" checks.
  - These checks fail on the reviewer's `1100% of weekly limit` mutant, because `toHaveText` with a string matches the whole text.
- [x] R1.4 Run `pnpm build:shared && node --test packages/pi-sdk-driver/test/session-usage.test.mts`, `pnpm test:desktop-unit`, the core test above, `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm lint`, and fix what they report. Run the reviewer's mutants again: an extension that publishes the raw reading, and an extension without the empty-result guard. Each must fail its test. Also run the renderer mutant that adds 1000 to the reached percentage. It must fail the core test.

## Review fix round 2

The finding is accepted. Only the test changes. No product code, scenario text or Verified-by command changes.

- [x] R2.1 Make the 5-hour limit required in the last-hour test (finding: `five?.earlier` is undefined when the 5-hour limit is missing, so the test passes when that limit is dropped). In `packages/pi-sdk-driver/test/session-usage.test.mts`, test `"each limit carries the oldest reading of the last hour"`, put these checks before the existing `earlier` checks:
  - `assert.deepEqual(latest?.limits.map((limit) => limit.windowMinutes), [300, 10080]);`
  - `assert.ok(five);` and `assert.ok(week);`
  - `assert.ok(Math.abs(five.usedPercent - 10) < 1e-9);` and `assert.ok(Math.abs(week.usedPercent - 99) < 1e-9);`
  - Change `assert.equal(five?.earlier, undefined)` to `assert.equal(five.earlier, undefined)`. Change the `week?.` accesses to `week.`.
  - Keep the test name.
- [x] R2.2 Run `pnpm build:shared && node --test packages/pi-sdk-driver/test/session-usage.test.mts` and `pnpm lint`. Then run the reviewer's mutant: the publish line drops the 5-hour window when another window is present. The test must fail. Restore the code and confirm the test passes again.
