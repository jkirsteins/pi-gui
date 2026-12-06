## Why

The context meter's hover card shows how much of each plan limit (5-hour, weekly) is used and when it resets, but not whether the current pace will exhaust the limit before that reset. Users have to do the arithmetic themselves to know if they need to slow down.

## What Changes

- For each plan limit in the hover card, estimate when it runs out at the average pace since the window started (the approach CodexBar and TokenEater use: rate = used percent / time elapsed in the window).
- Show one line under each limit: "At this pace: lasts until reset", or "At this pace: out in <duration>, <duration> before reset" (warning tone), or "Limit reached".
- Show no estimate while less than 8% of the window has passed, when the reset time is unknown, or when the reading belongs to an earlier window.
- Measure the pace at the time the limit was reported, so an older reading does not look slower than it was.

Out of scope (tracked as backlog ideas): a historical weekly usage profile with run-out probability, a workweek schedule that ignores off days, and recent-pace estimates from stored readings.

## Capabilities

### New Capabilities

- `plan-limit-estimate`: estimating from a provider's plan-limit reading when the limit runs out at the current average pace, and showing it in the context meter's hover card.

### Modified Capabilities

(none)

## Impact

- `apps/desktop/src/features/conversation/context-meter.tsx`: new line per plan limit.
- New pure estimate module under `apps/desktop/src/features/conversation/`.
- `apps/desktop/src/styles/context-meter.css`: warning tone for the estimate line.
- New tests: `apps/desktop/tests/unit/plan-limit-estimate.spec.ts`, `apps/desktop/tests/core/context-meter-plan-limits.spec.ts`.
- No change to how plan limits are read from provider headers or to the session-driver types.
