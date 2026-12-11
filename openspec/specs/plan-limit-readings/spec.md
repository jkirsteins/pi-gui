# plan-limit-readings Specification

## Purpose

TBD - created by archiving change plan-limit-accuracy. Update Purpose after archive.

## Requirements

### Requirement: Readings come from every response, including refused ones

The system SHALL read plan-limit headers from every provider response, whatever its HTTP status. A refused request (for example HTTP 429) whose headers carry plan limits SHALL replace the provider's previous reading, so the hover card stops showing the last good reading.

#### Scenario: A refused request shows its plan limit as reached

- **WHEN** a thread's provider first answers with a weekly limit at 40% used, and then refuses the next request with HTTP 429 and the headers `anthropic-ratelimit-unified-status: rejected`, `anthropic-ratelimit-unified-representative-claim: seven_day`, `anthropic-ratelimit-unified-reset` 3 hours from now and `anthropic-ratelimit-unified-7d-utilization: 0.99`, and the user hovers the context meter
- **THEN** the card shows "100% of weekly limit", "resets in 2 hr 59 min" or "resets in 3 hr 0 min", and "Limit reached", and no "At this pace" line
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/context-meter-plan-limits.spec.ts -g "a refused request shows its plan limit as reached"`

### Requirement: A rejected status marks the claimed window as reached

When a response's unified status is `rejected`, the system SHALL report the window its representative claim names as 100% used, with the unified reset time, and SHALL add that window when the response has no reading for it. `five_hour` names the 5-hour window. Claims starting with `seven_day` name the weekly window. Other windows SHALL stay as read. A missing or unknown claim SHALL leave every window as read.

#### Scenario: Rejected weekly claim

- **WHEN** a response has status `rejected`, claim `seven_day`, unified reset R, a 5-hour utilization of 0.4 with its own reset, and no weekly utilization
- **THEN** the reading has the 5-hour window at 40% with its own reset, and the weekly window at 100% with reset R
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a rejected status marks the claimed window as reached" packages/pi-sdk-driver/test/session-usage.test.mts`

#### Scenario: Rejected status without a claim

- **WHEN** a response's only plan header is `anthropic-ratelimit-unified-status: rejected`, which is what pi-claude-bridge reports for a 429 that carried no plan headers
- **THEN** the response gives no reading, so the previous reading stays
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a rejected status without a claim gives no reading" packages/pi-sdk-driver/test/session-usage.test.mts`

### Requirement: Each limit carries an earlier reading from the last hour

The system SHALL keep each provider's plan-limit readings from the last 60 minutes in memory. Each limit in the latest reading SHALL carry the used percent and time of the oldest kept reading that has a limit with the same window length and was taken before the latest reading. A limit with no such reading SHALL carry none.

#### Scenario: The oldest reading of the last hour is the earlier reading

- **WHEN** a provider reported the weekly limit at 90% 70 minutes ago, 96% 50 minutes ago and 98% 10 minutes ago, and now reports it at 99% together with a 5-hour limit it never reported before
- **THEN** the weekly limit carries the earlier reading 96% from 50 minutes ago, and the 5-hour limit carries no earlier reading
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "each limit carries the oldest reading of the last hour" packages/pi-sdk-driver/test/session-usage.test.mts`
