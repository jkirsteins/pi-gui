# response-billing Specification

## Purpose

TBD - created by archiving change record-response-billing-type. Update Purpose after archive.

## Requirements

### Requirement: Each thread records the billing type of its latest response

For a thread on `anthropic`, `openai` or `openai-codex`, the usage snapshot SHALL carry `billing` (`plan`, `extra_usage`, `api_key` or `unknown`) from the latest response that was not refused, classified by the shared `classifyBilling` (`design.md` Decisions 1 and 2). A refused response SHALL NOT change it. No signal, or no response yet on the current provider, SHALL give `unknown`. It SHALL live in memory only. Other providers SHALL have no `billing` field.

#### Scenario: The latest response decides the billing type

- **GIVEN** a thread on provider `anthropic`, before any reply
- **THEN** its usage snapshot has `billing: "unknown"`
- **WHEN** a turn's response is HTTP 200 with `anthropic-ratelimit-unified-status: allowed`, `anthropic-ratelimit-unified-representative-claim: seven_day` and `anthropic-ratelimit-unified-overage-status: rejected`
- **THEN** the snapshot at the end of that turn has `billing: "plan"`
- **WHEN** the next turn's response is HTTP 200 with no rate-limit headers
- **THEN** the snapshot has `billing: "unknown"`
- **WHEN** the next turn's response is HTTP 200 with `anthropic-ratelimit-requests-limit: 50` and no unified headers
- **THEN** the snapshot has `billing: "api_key"`
- **WHEN** the thread then switches to a model on provider `openai-codex` and has no reply on it yet
- **THEN** the snapshot has `billing: "unknown"`
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "the latest response decides the billing type" packages/pi-sdk-driver/test/response-billing.test.mts`

#### Scenario: A refused response keeps the shown billing type

- **GIVEN** a thread on provider `openai-codex` whose last turn's response was HTTP 200 with `x-codex-plan-type: prolite`, `x-codex-primary-window-minutes: 10080` and `x-codex-primary-used-percent: 7`, so its snapshot has `billing: "plan"`
- **WHEN** the next turn's response is HTTP 429 with the primary window at 100 percent used and `x-codex-credits-has-credits: False`, and the turn ends with an error
- **THEN** the snapshot after that turn still has `billing: "plan"`
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a refused response keeps the shown billing type" packages/pi-sdk-driver/test/response-billing.test.mts`

#### Scenario: Other providers carry no billing type

- **WHEN** a thread on provider `usage-test` (a custom provider) gets a response with the plan headers of the scenario above
- **THEN** its usage snapshot has no `billing` field
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "other providers carry no billing type" packages/pi-sdk-driver/test/response-billing.test.mts`

### Requirement: pi-gui sessions use the SSE transport

Every pi session that pi-gui binds SHALL pass `transport: "sse"` to its stream function, so ChatGPT Plus/Pro (`openai-codex`) responses report their headers. pi-gui SHALL NOT write the transport to the user's pi settings. See `design.md` Decision 3.

#### Scenario: A Codex thread asks for SSE without changing the user's setting

- **GIVEN** the agent dir's `settings.json` has `transport: "websocket"`
- **WHEN** a thread on provider `openai-codex` runs a turn
- **THEN** the stream function receives `options.transport === "sse"`
- **AND** `settings.json` still has `transport: "websocket"` after the turn
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a codex thread asks for sse without changing the user's setting" packages/pi-sdk-driver/test/response-billing.test.mts`

### Requirement: The thread shows the billing type and a cost that follows it

When the usage snapshot has `billing`, the context meter card SHALL show a `Billed to` row in "This thread". The card's Cost row and the task summary's cost SHALL follow the billing type, with a dollar amount only for `api_key` (table in `design.md` Decision 4). Without `billing`, the card SHALL show no `Billed to` row and both costs SHALL keep today's text.

#### Scenario: The card shows the billing type and its cost

- **WHEN** the selected thread's usage snapshot has `totals.cost: 1.5`, `subscription: true`, and in turn `billing` set to `plan`, `extra_usage`, `api_key` and `unknown`, and the user hovers the context meter
- **THEN** the card's `Billed to` row and Cost row read, in turn: `Plan` and `Included in plan`; `Extra usage` and `Extra usage`; `API key` and `$1.50`; `Unknown until the next reply` and `Unknown`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/context-meter-billing.spec.ts -g "the card shows the billing type and its cost"`

#### Scenario: A thread without a billing type keeps today's cost row

- **WHEN** the selected thread's usage snapshot has no `billing`, `totals.cost: 1.5`, and `subscription` first `true` and then `false`, and the user hovers the context meter
- **THEN** the card has no `Billed to` row
- **AND** its Cost row reads `Subscription` and then `$1.50`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/context-meter-billing.spec.ts -g "a thread without a billing type keeps today's cost row"`

#### Scenario: The task summary cost follows the billing type

- **WHEN** the task summary model is built with a usage snapshot that has `totals.cost: 1.5` and `subscription: true`, and in turn `billing: "plan"`, `billing: "api_key"` and no `billing`
- **THEN** its `cost` is, in turn, `Included in plan`, `$1.50` and `Subscription`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-summary-model.spec.ts -g "the task summary cost follows the billing type"`
