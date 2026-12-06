# Design

## Context

`generateThreadTitle` (`packages/pi-sdk-driver/src/thread-title-generator.ts`) builds a throwaway `ModelRuntime` from `auth.json` and `models.json` plus an empty resource loader, so providers registered by extensions are never present. `modelRuntime.getModel("claude-bridge", ...)` returns undefined and the function returns `null`; the desktop only logs "generation returned empty" (`apps/desktop/electron/workspace/app-store-worktree.ts`). See proposal.md - Why.

The desktop main process bundles `pi-sdk-driver` from its TypeScript source (`apps/desktop/tsconfig.paths.json` -> `out/main`), so any non-TypeScript asset read at runtime would need extra build and packaging wiring.

## Goals / Non-Goals

**Goals:**

- Pick a usable title model deterministically: selected model if usable, else the first fallback with credentials, else none.
- Keep the guidance text in one file that contains only prose.

**Non-Goals:**

- Loading extensions or reusing the `RuntimeSupervisor` workspace runtime for titles (user chose the simple fallback).
- Retrying with a fallback after a request to a usable model fails at the network or provider level.
- Any UI notice for a missing title model; any user setting to choose the title model.
- Changing the `generateThreadTitle` driver interface or the desktop auto-title flow.

## Decisions

1. **"Usable" means known to the title runtime and pi's own `modelRuntime.checkAuth(provider)` reports credentials** (the check `AgentSession.setModel` uses). It runs before session creation so a fallback can be chosen. `getAuth(provider).auth.apiKey` was rejected in review: providers with ambient credentials (e.g. `amazon-bedrock` via `AWS_PROFILE`) return `{ auth: {} }` from `getAuth`, so a model that works in pi was skipped and the first prompt went to another provider. Alternative: try the selected model and fall back on error - rejected, slower and turns provider errors into silent provider switches.

2. **Fixed ordered fallback list in the generator:** `anthropic/claude-haiku-5-5`, `openai/gpt-5.4-mini`, `google/gemini-flash-latest`, `github-copilot/claude-haiku-5.5`. All four exist in the built-in catalog (checked 2026-12-06 against the installed `@earendil-works/pi-coding-agent`). Small, fast models across the common subscription and API-key providers. `gemini-flash-latest` is an alias so it does not go stale. Alternative: scan all available models for a "small" one by name - rejected, unpredictable.

3. **No selected model also goes to the fallback list.** Today the session picks some default; going through the list makes behaviour deterministic. The desktop always passes the thread's model when it has one.

4. **Fallback runs with thinking `off`.** The thread's thinking level is tuned for the thread's model; passing "high" to a small model only slows the title. The selected model keeps the thread's thinking level as today.

5. **Reason logging lives in the generator.** It is the only place that knows why no model was usable. One `console.warn` containing "no usable title model" and `<provider>/<modelId>` of the selected model (or "none"). The desktop's existing "generation returned empty" warning stays.

6. **Guidance in `thread-title-prompt.ts` as two exported template literals** (`THREAD_TITLE_SYSTEM_PROMPT`, `THREAD_TITLE_INSTRUCTION`). The generator builds the user message as the instruction followed by the existing `<user_message>` wrapper. A TypeScript module needs no build or packaging changes; a `.md` file read at runtime would not ship in the bundled app without extra wiring (see Context). The file holds only the text plus a one-line header comment saying it is the place to tune title behaviour.

7. **Tests route built-in providers to a local server through `models.json`.** Spike (2026-12-06, scratch dir outside the worktree): a temp agent dir with `auth.json` `{"anthropic":{"type":"api_key","key":"test-key"}}` and `models.json` replacing provider `anthropic` with `baseUrl` = local server, `api: "openai-completions"`, and a model entry `claude-haiku-5-5`, made `getModel("anthropic","claude-haiku-5-5")` resolve to the local server; a real `createAgentSession` prompt sent one request to `/v1/chat/completions` with `model: "claude-haiku-5-5"` and returned the scripted text. The same spike confirmed `getModel("claude-bridge", ...)` is undefined in a runtime without extensions. So tests exercise the real fallback list with no test-only hooks in production code. Requests are told apart by the `model` field or by using separate servers per provider.

8. **Desktop test registers the extension provider globally** (an extension file under the test agent dir's `extensions/`) pointing at a scripted OpenAI-compatible server, so the thread's own run works while the title generator cannot see that provider. The fallback `anthropic/claude-haiku-5-5` is routed to a second scripted server via `models.json`. This is the claude-bridge situation without a real login. It reuses `apps/desktop/tests/helpers/scripted-openai-server.ts` and `launchDesktop({ agentDir, scrubProviderEnv: true })` as in `tests/core/cross-project-thread-messages.spec.ts`.

## Risks / Trade-offs

- [The first prompt goes to a different provider than the thread's] -> Only when the thread's model is unusable for titles, and only to a provider the user already signed in to. Stated in the proposal.
- [A fallback model id is removed from the catalog in a later pi release] -> That entry is skipped as unknown and the next one is tried; the driver test for the first entry fails and flags it.
- [`checkAuth` reports credentials for an expired OAuth token] -> The request fails, the generator returns null as today, and the desktop logs it. Not retried (non-goal).

## Migration Plan

None. No persisted data or interface changes. Rollback is a revert.
