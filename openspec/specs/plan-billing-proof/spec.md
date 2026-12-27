# plan-billing-proof Specification

## Purpose

TBD - created by archiving change prove-plan-sign-in-billing. Update Purpose after archive.

## Requirements

### Requirement: Response headers decide the billing type

`classifyBilling(provider, status, headers)` in `scripts/plan-billing.mjs` SHALL return `{ billing, why }`. `billing` is one of `plan`, `extra_usage`, `api_key`, `refused` or `unknown`. `why` names the headers that decided it. Header names SHALL match without regard to case. The rules are in `design.md`, Decision 2. Provider `anthropic` uses the Anthropic rules. Providers `openai-codex` and `openai` use the OpenAI rules.

#### Scenario: Anthropic responses get the right billing type

- **WHEN** `classifyBilling` is given these `anthropic` responses:
  1. the live capture: HTTP 200, `anthropic-ratelimit-unified-status: allowed`, `anthropic-ratelimit-unified-representative-claim: seven_day`, `anthropic-ratelimit-unified-overage-status: rejected`
  2. HTTP 200, unified status `allowed`, claim `overage`, overage status `allowed`
  3. HTTP 200, unified status `rejected`, claim `five_hour`, overage status `allowed_warning`
  4. HTTP 429, unified status `rejected`, claim `five_hour`, overage status `rejected`
  5. HTTP 200, `anthropic-ratelimit-requests-limit: 50` and `anthropic-ratelimit-tokens-remaining: 1000`, no unified headers
  6. HTTP 200 with no rate-limit headers
  7. HTTP 401 with no rate-limit headers
  8. HTTP 200 with only `anthropic-ratelimit-unified-7d-utilization: 0.23`
  9. HTTP 200, unified status `allowed`, no representative claim
  10. HTTP 200, unified status `allowed`, claim `unknown_window`
- **THEN** the billing types are, in order: `plan`, `extra_usage`, `extra_usage`, `refused`, `api_key`, `unknown`, `refused`, `unknown`, `unknown`, `unknown`
- **AND** case 1 also gives `plan` when every header name is in upper case
- **Verified by:** `node --test --test-name-pattern "anthropic responses get the right billing type" scripts/plan-billing.test.mjs`

#### Scenario: OpenAI responses get the right billing type

- **WHEN** `classifyBilling` is given these responses:
  1. the live capture, provider `openai-codex`: HTTP 200, `x-codex-plan-type: prolite`, `x-codex-primary-window-minutes: 10080`, `x-codex-primary-used-percent: 7`, `x-codex-secondary-window-minutes: 0`, `x-codex-secondary-used-percent: 0`, `x-codex-credits-has-credits: True`, `x-codex-credits-unlimited: False`
  2. provider `openai-codex`, HTTP 200, primary window 10080 minutes at 100 percent used, `x-codex-credits-has-credits: True`
  3. provider `openai-codex`, HTTP 429, primary window 10080 minutes at 100 percent used, `x-codex-credits-has-credits: False`
  4. provider `openai`, HTTP 200, `x-ratelimit-limit-requests: 500` and `x-ratelimit-remaining-tokens: 1`, no `x-codex-` headers
  5. provider `openai-codex`, HTTP 200 with no `x-codex-` and no `x-ratelimit-` headers
  6. provider `openai`, HTTP 401 with no rate-limit headers
  7. provider `openai-codex`, HTTP 200, the live capture with the primary window at 7 percent and an active secondary window (`x-codex-secondary-window-minutes: 300`) at 100 percent, `x-codex-credits-has-credits: True`
  8. provider `openai-codex`, HTTP 200 with only `x-codex-turn-state`
  9. provider `openai-codex`, HTTP 200, the live capture without `x-codex-plan-type`
  10. provider `openai-codex`, HTTP 200, `x-codex-plan-type: prolite`, primary window 10080 minutes at 100 percent, secondary window 0 minutes, `x-codex-credits-has-credits: False`, `x-codex-credits-unlimited: False`
- **THEN** the billing types are, in order: `plan`, `extra_usage`, `refused`, `api_key`, `unknown`, `refused`, `extra_usage`, `unknown`, `unknown`, `unknown`
- **Verified by:** `node --test --test-name-pattern "openai responses get the right billing type" scripts/plan-billing.test.mjs`

### Requirement: The proof command exits by the billing each response reports

`pnpm proof:plan-billing` SHALL send one request per stored plan sign-in and expect `plan`, and one request per set API key and expect `api_key`. It SHALL log `skipped:` for an unset key, and SHALL NOT send a plan request without a stored sign-in. It SHALL exit 0 only when every target got its expected type. A thrown request or an error stop counts as `refused`. The log SHALL hold no id, token, cookie or provider error text. See `design.md` Decisions 3 and 4.

#### Scenario: A missing API key is skipped without failing

- **WHEN** `runProof` runs with an `env` that has no `ANTHROPIC_API_KEY` and an empty `OPENAI_API_KEY`, a `hasPlanSignIn` that returns true, and a fake `send` that returns the two live plan captures
- **THEN** `send` is called exactly twice: for `anthropic` without an API key and for `openai-codex` without an API key
- **AND** the log has a line that starts with `skipped:` and names `anthropic`, and one that starts with `skipped:` and names `openai`
- **AND** the exit code is 0
- **Verified by:** `node --test --test-name-pattern "a missing api key is skipped without failing" scripts/plan-billing.test.mjs`

#### Scenario: Any billing other than the expected one fails the proof

- **WHEN** `runProof` runs with a fake `send` and a `hasPlanSignIn` that returns true unless a case says otherwise, in these cases:
  1. no keys; the `anthropic` plan request returns the extra usage response (Anthropic case 2)
  2. no keys; the `openai-codex` plan request returns the API key response (OpenAI case 4)
  3. no keys; the `anthropic` plan request throws
  4. no keys; the `openai-codex` plan request returns the live capture with `stopReason: "error"`
  5. no keys; the `anthropic` plan request returns HTTP 200 with no headers
  6. both keys set; plan requests return the live captures; the API key requests return the API key responses (Anthropic case 5, OpenAI case 4)
  7. both keys set; plan requests return the live captures; the `openai` API key request returns the `openai-codex` live capture
  8. no keys; the `anthropic` plan request throws an error whose message is `fake-key-in-message req_fake_id`
  9. no keys; the `openai-codex` plan request returns the live capture with `stopReason: "error"` and `errorMessage: "fake-key-in-message req_fake_id"`
  10. `ANTHROPIC_API_KEY` set; `hasPlanSignIn` returns false for `anthropic`; the other requests return their expected responses
- **THEN** the exit codes are, in order: 1, 1, 1, 1, 1, 0, 1, 1, 1, 1
- **AND** in cases 3, 4, 8 and 9, the failing target's report has `"billing": "refused"`, and the log also holds the report of the other plan target with `"billing": "plan"`
- **AND** in case 10, `send` is never called for `anthropic` without an API key, the log holds an `anthropic` plan report with `"billing": "refused"`, and the `openai-codex` plan request and the `anthropic` API key request are still sent
- **AND** in cases 6 and 7, `send` gets the key from `env` for the `anthropic` and `openai` API key requests
- **AND** in every case, the log contains none of the values of the headers `x-codex-turn-state`, `anthropic-organization-id`, `x-oai-request-id` and `set-cookie`, which the fake responses carry, and neither `fake-key-in-message` nor `req_fake_id`
- **Verified by:** `node --test --test-name-pattern "any billing other than the expected one fails the proof" scripts/plan-billing.test.mjs`

#### Scenario: The live plan sign-ins bill the plan

- **WHEN** `pnpm proof:plan-billing` runs on a machine where `~/.pi/agent/auth.json` holds the user's Claude Pro/Max sign-in for `anthropic` and ChatGPT Plus/Pro sign-in for `openai-codex`
- **THEN** it prints a report with `"billing": "plan"` for `anthropic` and for `openai-codex`
- **AND** it exits 0
- **Verified by:** `pnpm proof:plan-billing`

### Requirement: CI runs the offline billing tests

The root script `test:guards` SHALL run `scripts/plan-billing.test.mjs`, so every CI run checks the billing rules and the proof runner.

#### Scenario: test:guards includes the billing tests

- **WHEN** the `test:guards` script in the root `package.json` is read
- **THEN** its file list contains `scripts/plan-billing.test.mjs`
- **Verified by:** `node -e 'const s=require("./package.json").scripts["test:guards"]; process.exit(/(^| )scripts\/plan-billing\.test\.mjs( |$)/.test(s)?0:1)'`

### Requirement: The parent task records the billing signals

The notes of the epic task TASK-470 SHALL name the billing signals for both makers from `design.md` Decision 2 and the command that proves them. The backlog tools write them in the primary checkout.

#### Scenario: TASK-470's notes name the signals for both makers

- **WHEN** the notes section (between `SECTION:NOTES:BEGIN` and `SECTION:NOTES:END`) of TASK-470's task file in the primary checkout's `backlog/tasks/` is read
- **THEN** it contains `pnpm proof:plan-billing`, the Anthropic plan signal `anthropic-ratelimit-unified-representative-claim`, the Anthropic API key signal `anthropic-ratelimit-requests`, the OpenAI plan signal `x-codex-plan-type` and the OpenAI API key signal `x-ratelimit-`
- **Verified by:** `sh -c 'n=$(sed -n "/SECTION:NOTES:BEGIN/,/SECTION:NOTES:END/p" "/Users/janis.kirsteins/Projects/pi-gui/backlog/tasks/task-470 - "*.md); for s in "pnpm proof:plan-billing" "anthropic-ratelimit-unified-representative-claim" "anthropic-ratelimit-requests" "x-codex-plan-type" "x-ratelimit-"; do printf "%s" "$n" | grep -qF -- "$s" || exit 1; done'`
