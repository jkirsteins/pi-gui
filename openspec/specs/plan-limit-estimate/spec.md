# plan-limit-estimate Specification

## Purpose

Tells the user, from the provider's latest plan-limit reading, whether their average pace in the current window will use up the limit before it resets, and if so when.

## Requirements

### Requirement: Run-out estimate from the average pace

The system SHALL estimate each plan limit's run-out time from the faster of its average pace and its recent pace, measured at the time the limit was reported. Average pace = used percent / time since window start. Recent pace = (rise since the limit's earlier reading - 1 point for rounding) / time since that reading. Run-out = reading time + remaining percent / pace. The system SHALL say the limit lasts until reset when that time is at or after the reset.

#### Scenario: On pace to run out before reset

- **WHEN** a weekly limit reads 60% used, reported 3 days into its window, and the estimate is made at the reading time
- **THEN** the estimate says it runs out 2 days from now, 2 days before reset
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "a limit used faster than its window passes runs out before reset"`

#### Scenario: On pace to last until reset

- **WHEN** a weekly limit reads 22% used, reported 2 days 21 hours into its window
- **THEN** the estimate says it lasts until reset
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "a limit used slower than its window passes lasts until reset"`

#### Scenario: Nothing used yet

- **WHEN** a limit reads 0% used and at least 8% of its window has passed
- **THEN** the estimate says it lasts until reset
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "an unused limit lasts until reset"`

#### Scenario: Pace is measured at the reading, not at the current time

- **WHEN** the reading from the first scenario is one day old when the estimate is made
- **THEN** the estimate says it runs out 1 day from now, 2 days before reset
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "an older reading keeps the pace it was reported at"`

#### Scenario: A faster recent pace sets the run-out time

- **WHEN** a weekly limit reads 99% used, reported 3 hours 16 minutes before its reset, and carries an earlier reading of 96% from one hour before
- **THEN** the estimate says it runs out 30 minutes after the reading, 2 hours 46 minutes before reset
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "a faster recent pace sets the run-out time"`

#### Scenario: A one-point rise keeps the average pace

- **WHEN** the same limit instead carries an earlier reading of 98% from one hour before
- **THEN** the estimate is the same as for that limit with no earlier reading
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "a one-point rise keeps the average pace"`

### Requirement: No estimate when the pace cannot be trusted or known

The system SHALL give no run-out estimate when less than 8% of the window had passed at the reading, when the limit has no reset time, when the reset time has passed, or when the reading was taken before the current window started. It SHALL report the limit as reached when it reads 100% or more.

#### Scenario: Too early in the window

- **WHEN** a weekly limit reads 5% used, reported 10 hours into its window (under 8% of 7 days)
- **THEN** there is no estimate
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "a reading early in the window gives no estimate"`

#### Scenario: No reset time

- **WHEN** a limit has no reset time
- **THEN** there is no estimate
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "a limit without a reset time gives no estimate"`

#### Scenario: Reset time has passed

- **WHEN** the estimate is made after the limit's reset time
- **THEN** there is no estimate
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "a limit past its reset gives no estimate"`

#### Scenario: Reading from an earlier window

- **WHEN** the reading was reported before the limit's current window started
- **THEN** there is no estimate
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "a reading from an earlier window gives no estimate"`

#### Scenario: Limit reached

- **WHEN** a limit reads 100% used
- **THEN** the estimate says the limit is reached
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/plan-limit-estimate.spec.ts -g "a fully used limit is reported as reached"`

### Requirement: The hover card shows the estimate

The context meter's hover card SHALL show, under each plan limit with an estimate, one line: "At this pace: lasts until reset", "At this pace: out in <duration>, <duration> before reset" in the warning tone, or "Limit reached". A limit without an estimate SHALL show no such line.

#### Scenario: Card warns about a limit that runs out before reset

- **WHEN** the session's usage carries a weekly limit on pace to run out before reset and the user hovers the context meter
- **THEN** the card shows "At this pace: out in" followed by both durations and "before reset", in the warning tone
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/context-meter-plan-limits.spec.ts -g "the card warns when a plan limit runs out before reset"`

#### Scenario: Card says a limit lasts until reset

- **WHEN** the session's usage carries a weekly limit on pace to last and the user hovers the context meter
- **THEN** the card shows "At this pace: lasts until reset", not in the warning tone
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/context-meter-plan-limits.spec.ts -g "the card says when a plan limit lasts until reset"`

#### Scenario: Card says a limit is reached

- **WHEN** the session's usage carries a weekly limit at 100% used and the user hovers the context meter
- **THEN** the card shows "Limit reached" under that limit and no "At this pace" line
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/context-meter-plan-limits.spec.ts -g "the card says when a plan limit is reached"`

#### Scenario: Card shows no estimate early in the window

- **WHEN** the session's usage carries a weekly limit read under 8% into its window and the user hovers the context meter
- **THEN** the card shows the limit row but no "At this pace" line
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/context-meter-plan-limits.spec.ts -g "the card shows no estimate early in a window"`
