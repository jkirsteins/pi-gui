## Why

The epic TASK-470 retires the bundled Claude bridge and runs every model on pi's built-in providers. That is only safe if pi's built-in plan sign-ins are charged to the plan, not to extra usage or an API account. TASK-48 once found pi's built-in Claude plan sign-in refused. This change is backlog task TASK-470.1: the go/no-go proof for the epic. A spike on pi 1.8.0 (2026-12-24) found both plan sign-ins work and billed to the plan, so the epic is a go. This change makes that proof repeatable and names the billing signal per maker.

## What Changes

- A new command, `pnpm proof:plan-billing`, sends one tiny request through each maker's plan sign-in with pi's own providers and the user's real sign-ins in `~/.pi/agent/auth.json`: provider `anthropic` (Claude Pro/Max) and provider `openai-codex` (ChatGPT Plus/Pro). It exits non-zero unless each response reports plan billing. Extra usage, API billing, a refusal and an unknown answer all fail.
- When `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` is set, the command also sends one request with that key (providers `anthropic` and `openai`) and fails unless the response reports API billing. When a key is not set, it prints a "skipped" line for that part and does not fail.
- Pure rules turn a response's HTTP status and headers into one billing type: `plan`, `extra_usage`, `api_key`, `refused` or `unknown`. Offline tests cover every type for both makers, with no network and no sign-in. CI runs them.
- The command prints only billing signal headers, never tokens, ids or cookies.
- The billing signals per maker go into the notes of the parent task TASK-470.

Not in this change: any app behaviour; Settings and API key storage (TASK-470.3); recording the billing type per response in the app (TASK-470.2); the "Sign in with ChatGPT" OAuth path on the plain `openai` provider.

## Capabilities

### New Capabilities

- `plan-billing-proof`: the billing rules for Anthropic and OpenAI responses, and the live proof command with its plan part, its optional API key part and its exit code.

### Modified Capabilities

None.

## Impact

- New files: `scripts/plan-billing.mjs` (rules and proof runner), `scripts/prove-plan-billing.mjs` (live entry point), `scripts/plan-billing.test.mjs` (offline tests).
- `package.json`: a new script `proof:plan-billing`, and the new test file in `test:guards`.
- No product code changes. No new dependencies: the command loads `@earendil-works/pi-coding-agent`, which the workspace already installs.
