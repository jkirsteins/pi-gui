## Context

Backlog task TASK-470.1 is the go/no-go proof for the epic TASK-470 (retire the Claude bridge, run every model on pi's built-in providers). A model choice in the epic has a billing type: plan, extra usage or API key. The proof must show that pi's built-in plan sign-ins bill the plan, and it must name the signal that tells the billing types apart for each maker. Later subtasks (TASK-470.2 and on) build on these signals.

A helper spike on 2026-12-24, on pi 1.8.0, sent one request through each plan sign-in. Both returned HTTP 200 and carried plan headers. TASK-48's refusal on pi 1.4.0 is gone. The prototype is `/tmp/task-470-1-spike/probe-plan-signals.mjs`, with a redacted capture in `/tmp/task-470-1-spike/run1.json`.

## Goals / Non-Goals

Goals:

- A repeatable live check, committed to the repo, that is strict about plan billing.
- An optional API key part that does not block when no key is set.
- Offline tests of the billing rules that CI runs.

Non-goals:

- Any app behaviour. The app's own classifier, `classifyProviderResponse` in `packages/pi-sdk-driver/src/session-usage.ts`, stays as it is. TASK-470.2 extends the app.
- Settings and API key storage (TASK-470.3).
- The "Sign in with ChatGPT" OAuth path on the plain `openai` provider.

## Decisions

### 1. Files and commands

- `scripts/plan-billing.mjs`: pure module. Exports `classifyBilling`, `pickSignalHeaders`, `runProof` and the constant `TARGETS`. It imports nothing from pi, so the offline tests need no install of pi and no network.
- `scripts/prove-plan-billing.mjs`: live entry point. It builds the real `send` (Decision 3), calls `runProof({ env: process.env, send, log: console.log })` and calls `process.exit` with the result.
- `scripts/plan-billing.test.mjs`: `node:test` tests. One test per offline scenario, named exactly as the scenario in lower case: `anthropic responses get the right billing type`, `openai responses get the right billing type`, `a missing api key is skipped without failing`, `any billing other than the expected one fails the proof`. The live captures are inline constants in the test (copied from `run1.json`, ids replaced by fake values such as `"secret-turn-state"`).
- Root `package.json`: add `"proof:plan-billing": "node scripts/prove-plan-billing.mjs"`. Append `scripts/plan-billing.test.mjs` to the end of the file list in `test:guards`, so CI runs the offline tests.
- The worktree has no `node_modules`. Run `pnpm install` once in the worktree. The repo uses `node-linker=hoisted`, so `@earendil-works/pi-coding-agent` lands in the root `node_modules` and `scripts/prove-plan-billing.mjs` imports it by name.

Why plain `.mjs` scripts and no reuse of the existing rules: the Anthropic rules exist twice already, in `readUsage` (`plugins/lifecycle/src/usage.ts`) and `classifyProviderResponse` (`packages/pi-sdk-driver/src/session-usage.ts`). Neither knows OpenAI or API keys. Importing the driver needs `pnpm build:shared` first, and changing it is an app change, which is out of scope. The lifecycle plugin is kept independent on purpose. So this change keeps its own small rules, and the tests pin the same Anthropic cases those two use. TASK-470.2 moves the rules into the app.

### 2. Billing rules

Lower-case every header name and trim every value. Compare values without regard to case.

Anthropic (provider `anthropic`). Let `U` be `anthropic-ratelimit-unified-`. Check in this order; the first match wins:

1. No header starts with `U`, and some header matches `^anthropic-ratelimit-(requests|tokens|input-tokens|output-tokens)-` -> `api_key`.
2. No header starts with `U` -> `refused` when status >= 400, else `unknown`.
3. `U + "representative-claim"` starts with `overage` -> `extra_usage`.
4. `U + "status"` is `rejected` and `U + "overage-status"` is `allowed` or `allowed_warning` -> `extra_usage`.
5. Status is 429, or `U + "status"` is `rejected` -> `refused`.
6. Status < 400, `U + "status"` is `allowed` or `allowed_warning`, and `U + "representative-claim"` matches `^(five_hour|seven_day)` (for example `five_hour`, `seven_day`, `seven_day_opus`) -> `plan`. This is the positive plan evidence. The live capture has status `allowed` and claim `seven_day`.
7. Status < 400 -> `unknown` (unified headers, but no positive plan evidence, for example only `U + "7d-utilization"`).
8. Otherwise -> `refused`.

OpenAI (providers `openai-codex` and `openai`). Check in this order:

1. No header starts with `x-codex-`, and some header matches `^x-ratelimit-(limit|remaining|reset)-(requests|tokens)` -> `api_key`.
2. No header starts with `x-codex-` -> `refused` when status >= 400, else `unknown`.
3. Status is 429 -> `refused`.
4. Some window `w` in `primary`, `secondary` has `x-codex-<w>-window-minutes` > 0 and `x-codex-<w>-used-percent` >= 100, and `x-codex-credits-has-credits` or `x-codex-credits-unlimited` is `true` -> `extra_usage`. Either window counts: a primary window at 7 percent with an active secondary window at 100 percent and credits is `extra_usage`.
5. Status < 400, `x-codex-plan-type` is not empty, and some window `w` has `x-codex-<w>-window-minutes` > 0 and a finite `x-codex-<w>-used-percent` below 100 -> `plan`. This is the positive plan evidence. The live capture has plan type `prolite` and an active primary window (10080 minutes) at 7 percent.
6. Status < 400 -> `unknown` (`x-codex-` headers, but no positive plan evidence, for example only `x-codex-turn-state`, or every active window at 100 percent with no credits).
7. Otherwise -> `refused`.

`why` is a short text with the deciding header values, for example `status=allowed, claim=seven_day, overage-status=rejected`.

These rules are the signals the parent task's notes record:

| Maker | Plan | Extra usage | API key | Refused |
| --- | --- | --- | --- | --- |
| Anthropic | `anthropic-ratelimit-unified-*` present, status `allowed` or `allowed_warning`, claim a plan window (`five_hour`, `seven_day*`) | claim starts with `overage`, or unified status `rejected` with overage status `allowed*` | per-key `anthropic-ratelimit-{requests,tokens,input-tokens,output-tokens}-*`, no unified headers | HTTP 429 or unified status `rejected` without overage |
| OpenAI | `x-codex-*` present (`x-codex-plan-type`, window used-percent below 100) | no per-response flag; inferred: a window at >= 100 percent and credits available | `x-ratelimit-*` from api.openai.com, no `x-codex-*` | HTTP 429 (body `usage_limit_reached` or `usage_not_included`) |

### 3. Targets and the real `send`

`TARGETS` is, in this order:

| part | provider | model | key | expected |
| --- | --- | --- | --- | --- |
| plan | `anthropic` | `claude-haiku-4-5` | stored sign-in | `plan` |
| plan | `openai-codex` | `gpt-6-luna` | stored sign-in | `plan` |
| api_key | `anthropic` | `claude-haiku-4-5` | `env.ANTHROPIC_API_KEY` | `api_key` |
| api_key | `openai` | `gpt-5-mini` | `env.OPENAI_API_KEY` | `api_key` |

`runProof` always runs both plan targets. It runs an API key target only when its env value is set and not empty, and passes that value as `apiKey`. Otherwise it logs the skip line of Decision 4. It returns 0 only when every target it ran got its expected billing type, else 1. A thrown `send`, or a result with `stopReason: "error"`, counts as `refused`.

Before each plan target, `runProof` calls `await hasPlanSignIn(provider)`. When it returns false, `runProof` does not call `send` for that target. It logs a report with `billing: "refused"` and `why: "no stored plan sign-in for <provider>"`, and goes on with the next target. This stops pi from falling back to an env API key for a plan request (shown by the reviewer and by `PI_CODING_AGENT_DIR` with an empty `auth.json`: `getAuth("anthropic")` then returns `ANTHROPIC_API_KEY`). `runProof` takes `{ env, send, log, hasPlanSignIn }`. `scripts/prove-plan-billing.mjs` passes `hasPlanSignIn = async (provider) => (await planRuntime.listCredentials()).some((c) => c.providerId === provider && c.type === "oauth")`, using the same plan runtime that `send` uses. On this machine `listCredentials` returns type `oauth` for `anthropic` and `openai-codex`.

`send({ provider, model, apiKey })` returns `{ status, headers, stopReason }`. `headers` are the raw headers of the last HTTP response.

- Plan requests (`apiKey` undefined): one `ModelRuntime.create({ refreshOnCreate: false })` with the default auth path, so pi reads, refreshes and writes back the user's sign-ins as it always does. Call `await runtime.settleCredentialWrites?.()` before exit.
- API key requests: a separate `ModelRuntime.create({ refreshOnCreate: false, authPath })`, where `authPath` is `auth.json` with content `{}` in a fresh `fs.mkdtemp(os.tmpdir() + "/plan-billing-")` folder. Also pass `apiKey` in the request options. Remove the temp folder at the end.
- Each request: `runtime.complete(model, { messages: [{ role: "user", content: "Reply with the single word: ok", timestamp: Date.now() }] }, options)` with `maxTokens` 16 for `anthropic` and 64 otherwise, `maxRetries: 0`, `cacheRetention: "none"`, `transport: "sse"`, `reasoningEffort: "low"` for the OpenAI providers, and `onResponse: (r) => { last = r }`. The result's `status` and `headers` come from `last`. If `onResponse` never fired, return `status: 0` and empty headers.
- A model that `runtime.getModel` does not find makes `send` throw an `Error` with `code: "MODEL_NOT_FOUND"`.

`transport: "sse"` is required. pi-ai calls `onResponse` for Codex only on the HTTP/SSE transport. pi's default Codex transport is WebSocket, which never calls it.

### 4. What the report prints

One JSON object per request: `provider`, `model`, `part` (`plan` or `api_key`), `expected`, `billing`, `why`, `status`, `stopReason` and `headers`. The report never holds provider error text: an error body can echo a request id or the API key. `pickSignalHeaders(headers)` keeps only names that start with `anthropic-ratelimit-`, `x-codex-` or `x-ratelimit-`, and `retry-after`, and drops `x-codex-turn-state`. It never prints any other header, so ids, cookies and tokens never appear. A thrown `send` gives a report with `billing: "refused"`, `why: "request threw"` and `error` set to `error.code` when it is a string, else to `"Error"`. The error message is never printed. A skipped part prints `skipped: <provider> API key part, <ENV_NAME> is not set`.

### 5. When a live run fails

The command only exits 1 and prints the reports. The procedure is a task, not code: the lead adds a line starting `NO-GO:` with the failing report to the notes of TASK-470, and messages the epic workflow thread before any other subtask starts.

## Spikes and assumptions

- Live, 2026-12-24, pi 1.8.0 (helper spike): `anthropic` / `claude-haiku-4-5` and `openai-codex` / `gpt-6-luna` both returned HTTP 200 with the plan headers in Decision 2. The prototype classifier gave `plan` for both.
- Offline, 2026-12-24 (`/tmp/task-470-1-design/precedence.mjs`, fake keys, no network): with the real `auth.json` and `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` set, `getAuth` still returns the stored sign-in for `anthropic`, `openai-codex` and `openai`. So the plan part is not affected by a set key. It also showed that `openai` holds a stored ChatGPT OAuth token on this machine. With an `authPath` holding `{}`, `getAuth` returns the env key for `anthropic` and `openai`, and nothing for `openai-codex`. So the API key part needs the empty credential store of Decision 3, or it would send the OAuth token. The file stayed `{}` after the run.
- Offline: `runtime.getModel` finds `anthropic/claude-haiku-4-5`, `openai/gpt-5-mini` and `openai-codex/gpt-6-luna`.
- Assumed, not run (no API key on this machine): an Anthropic API key response carries the per-key `anthropic-ratelimit-requests-*` and `-tokens-*` headers and no unified headers (Anthropic rate-limit docs, saved in `/tmp/task-470-1-spike/rl.md`), and an api.openai.com response carries `x-ratelimit-*` and no `x-codex-*`. If a later run with a key shows otherwise, the API key part fails, which is the right outcome.
- Assumed: Codex extra usage has no per-response flag. It is inferred from a full window plus credits. Anthropic extra usage cannot be produced live today because the account's overage status is `rejected` (`out_of_credits`). Both are covered only by the offline cases.

## Risks / Trade-offs

- The live check needs the user's sign-ins on the machine, so CI cannot run it. CI runs only the offline tests.
- Each live run spends a few tokens of plan quota. With keys set, it spends a few cents of API billing.
- The rules are a third copy of the Anthropic rules until TASK-470.2 moves them into the app.

## Review bar

The scenario checks prove:

- The billing rules for both makers: plan, extra usage, API key, refused and unknown, from status and headers, including the two live captures, header names in upper case, extra usage from either Codex window, and `unknown` for responses with maker headers but no positive plan evidence.
- The proof runner: which requests it sends with and without keys, that it passes the env key to API key requests, the skip lines, the exit code for every billing type, that a thrown request and an error stop are reported as `refused` while the other plan target still runs, that a plan target without a stored sign-in is not sent, and that header values for ids, turn state and cookies, and provider error text, never reach the log.
- The live plan part, on this machine with the user's real sign-ins: both plan sign-ins report `plan` and the command exits 0.
- That `test:guards` runs the offline tests, so CI checks them.
- That TASK-470's notes name the plan and API key signals of both makers and the proof command. The check reads the file in the primary checkout, where the backlog tools write.

They leave out:

- The real `send` with an API key: that the empty credential store and the passed key reach the provider. No key exists on this machine. The offline precedence spike covers which credential pi picks.
- The live extra usage and refused paths, and the real API key headers. They cannot be produced on demand today.
- The temp folder cleanup and `settleCredentialWrites`.
- The real `hasPlanSignIn` in `scripts/prove-plan-billing.mjs` (it needs pi and a credential store). The live plan scenario runs it on the success path.
- The wording of TASK-470's notes beyond the named signals, and the no-go procedure, which is a task.
