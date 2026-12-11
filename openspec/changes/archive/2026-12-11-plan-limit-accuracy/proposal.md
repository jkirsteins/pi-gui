## Why

The context meter's "Plan limits" section said "99% of weekly limit, resets in 3 hr 16 min. At this pace: out in 1 hr 36 min". At the same time the Claude subscription was already refusing requests with 429 `rate_limit_error`. The popup was wrong for three reasons:

1. The run-out estimate uses the average pace since the window started. Heavy parallel use late in the week burns much faster than that average, so "out in 1 hr 36 min" was really minutes.
2. The driver reads plan-limit headers only from 2xx responses. Once requests fail with 429, the popup keeps the last good reading and keeps counting down.
3. The driver ignores `anthropic-ratelimit-unified-status`. pi-claude-bridge reports a refused request as HTTP 200 with this status set to `rejected`, so even the bridge path never shows "Limit reached".

Source backlog task: TASK-118 (recent pace from stored readings).

## What Changes

- The driver reads plan-limit headers from every provider response, whatever its HTTP status, so a refused 429 response updates the limits.
- When `anthropic-ratelimit-unified-status` is `rejected`, the window named by `anthropic-ratelimit-unified-representative-claim` reads 100% used, with the reset time from `anthropic-ratelimit-unified-reset`. The window is added when the response carries no reading for it.
- The driver keeps each provider's plan-limit readings of the last hour in memory. Each limit it reports carries the oldest reading of the same window from that hour.
- The run-out estimate uses the faster of two paces: the average pace since the window started, and the recent pace since that earlier reading. A one-point rise is treated as rounding noise.
- The hover card text does not change. A reached limit already shows "Limit reached" under its row with "resets in".
- Codex (`x-codex-*`) headers keep working as today.

## Capabilities

### New Capabilities

- `plan-limit-readings`: how the driver turns provider responses into plan-limit readings: which responses count, how a refused request marks a limit as reached, and which earlier reading each limit carries for the recent pace.

### Modified Capabilities

- `plan-limit-estimate`: the run-out estimate also uses the recent pace when it is faster than the average pace.

## Impact

- `packages/pi-sdk-driver/src/session-usage.ts`: `createPlanLimitsExtension`, `parsePlanLimitHeaders`, and a new pure helper that keeps the last hour of readings.
- `packages/pi-sdk-driver/src/session-supervisor.ts`: keeps the readings history per provider next to `planLimitsByProvider`.
- `packages/session-driver/src/usage.ts`: `SessionPlanLimit` gains an optional `earlier` reading.
- `apps/desktop/src/features/conversation/plan-limit-estimate.ts`: pace is the faster of average and recent pace.
- Tests: `packages/pi-sdk-driver/test/session-usage.test.mts`, `apps/desktop/tests/unit/plan-limit-estimate.spec.ts`, `apps/desktop/tests/core/context-meter-plan-limits.spec.ts`.
- Out of scope: new UI surfaces, persisting readings across restarts, workweek schedules (TASK-119), historical weekly profiles (TASK-117), and the edge-case tests of TASK-188.
