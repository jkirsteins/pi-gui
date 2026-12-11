## MODIFIED Requirements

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
