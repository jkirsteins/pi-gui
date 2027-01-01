## Context

Today `completeWithFallbackModel` in `packages/pi-sdk-driver/src/small-model-session.ts` (Refine and the activity summary) takes no model and no billing type. It uses the first model of `FALLBACK_MODELS` that has any credential, and an `anthropic` plan wins over an API key. The icon pick uses `runSmallModelPrompt` without a model, with the same result. The title gets the thread's model, but without its billing type in some starts.

PR #327 (TASK-470.7) adds the saved billing type of the default model and `newThreadModel` in the New thread screen. This change builds on it.

## Spike results (2026-12-30)

Run in a clone of PR #327 with `jk` merged in, with the driver change below patched in, against a local fake server. No real account was used.

Before the change, with all credentials set and a pick of `anthropic` with `api`, Refine, summary and icon went out with the plan token. Only the title used the key.

With the change, each of the four calls sent one request:

| Pick | Credential sent | Model (title / other three) |
| --- | --- | --- |
| `anthropic`, `api` | API key | own / `claude-haiku-5-5` |
| `anthropic`, `plan` or `extra_usage` | plan token | own / `claude-haiku-5-5` |
| `claude-bridge` | Anthropic plan token | `claude-haiku-5-5` for all |
| `openai`, `api` | OpenAI key | own / `gpt-5.4-mini` |
| `openai-codex`, `plan` | ChatGPT plan token, over HTTP | own / `gpt-6-luna` |

With only keys set, plan picks sent nothing. With only plans set, API key picks sent nothing. `openai` with a stored `plan` always sent nothing.

In the real app, with the wiring patched in and the default model on the API key, the icon, Refine, title and summary requests all carried the key. After the key was removed, Refine showed the missing-key text and sent nothing.

A thread that stopped for its billing in the real app asked for no summary: the stop is already in the thread's config when the run ends. Another thread in the same run did ask for one.

The activity summary races the core tests that count requests. In a clean clone, without this change, `auto-title-fallback`, `billing-stop` and one test of `model-picker-billing` failed because they saw one request more than expected: the summary, or in `model-picker-billing` a request that went away when the summary was stubbed. With the summary stubbed and the prototype in place, all tests of the three files passed.

Codex compresses its request body with zstd, so a fake server must decompress it to read the model.

The Refine calls of the driver spike returned `failed`, because the fake answer "Answer" is not in the form the refiner accepts. That does not affect what was sent.

## Decisions

### 1. The driver turns a pick into a credential, in one place

`small-model-session.ts` gets one function that turns a pick into a `ThreadBilling`: `claude-bridge` gives `anthropic` with `plan`; a provider in `BILLING_PROVIDER_IDS` gives its billing type, or `defaultBilling(provider, authPath)` when there is none; every other provider, or no pick, gives nothing. Both `runSmallModelPrompt` and `completeWithFallbackModel` use it, for the credentials and for the choice of model. With a billing, the only candidate after the pick's own model is the small model of that provider. Without one, `FALLBACK_MODELS` stays as it is.

`runSmallModelPrompt` keeps `model`, which it may use itself (title), and gets `pick`, which only gives the billing (icon). `refinePrompt`, `summarizeThreadActivity` and `pickWorkspaceIcon` get an optional `model: SessionModelSelection`, passed on as the pick.

Not chosen: letting each caller in the desktop resolve the billing. Four copies of the rule would drift, and that is how this fault came about.

### 2. Small requests use SSE

Both paths set `transport: "sse"`, as thread sessions do. pi's own default tries a WebSocket first for `openai-codex`.

### 3. A missing credential has its text from the driver

A `no-model` result of `refinePrompt` gets an optional `missing` text from `missingCredentialMessage(provider, billing)`. The New thread hook shows it, or the existing sign-in text when there is none. The other three requests stay silent with today's log line.

### 4. Where the desktop takes the pick from

| Request | Pick |
| --- | --- |
| Title | the created session's `config` (provider, model, billing), in `createThreadSession` of `app-store-worktree.ts`. For makers without a billing pick, the title model stays as today. |
| Activity summary | `sessionConfigBySession` for the thread's key, read at the time of the request. The owner's `summarize` input gets the key. |
| Refine | the provider, model and billing the New thread controller already shows. `refinePrompt` in the IPC contract gets an optional second argument, checked in `request-validation.ts`. |
| Icon | the effective model settings of the project and `savedDefaultBilling`. |

### 5. A stopped thread asks for no summary

`ThreadActivityOwner` gets a check that the store answers with its existing `isStoppedForBilling`. The owner asks it before each summary request, at the end of a run and at the 3-minute mark. The model-free line goes on.

## Risks

- A thread on `openai` with an old stored `plan` gets no title and no summary. It also cannot send, so nothing is lost.
- The small model names go out of date. They sit in one map next to `FALLBACK_MODELS`.
- A ChatGPT plan may not offer `gpt-6-luna` to every account. The request then fails as any failed small request does. The spike used a fake server, so this was not checked on a real account.

## Review bar

The two driver checks prove, for every pick, which credential and model leave the driver, and that nothing leaves without the credential. The app check proves that each of the four requests takes its pick from the right place, with one pick (`anthropic` with `api`) while a plan sign-in is also there. That is the case that failed before.

Left out, as accepted risk: the app wiring for the other picks, one test per model; answers and billing of real provider accounts; the project icon when the default model changes while a pick runs.
