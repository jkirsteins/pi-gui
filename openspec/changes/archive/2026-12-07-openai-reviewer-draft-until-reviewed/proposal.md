## Why

Today the lead marks the pull request ready in the PR stage, before any review, so reviewers and CI watchers see a "ready" PR that has not been reviewed yet. Review also runs on the same model family that wrote the code (Claude), which shares its blind spots; a reviewer from another vendor catches different bugs (state, races, migrations) at little extra cost on the ChatGPT plan. And in the sidebar nothing shows which vendor's model runs each worker, so a fallback or a mixed setup is invisible.

## What Changes

- The pull request stays a draft through build, PR and review. The lead marks it ready with `gh pr ready` only after review is clear and the change is archived, right before moving to monitor. The review gate refuses a pull request that is not a draft; the monitor gate refuses one that is still a draft.
- The reviewer role runs on `openai-codex/gpt-6.2-sol` at high effort (ChatGPT plan, Codex limits) instead of `claude-bridge/claude-opus-5-5`. Every other role is unchanged.
- When the reviewer's OpenAI model cannot be used at the moment the reviewer starts (no sign-in, or the model is unknown), the reviewer runs on `claude-bridge/claude-opus-5-5` instead, and a visible message in the reviewer thread names both models. No fallback during a running review.
- The reviewer's instructions adopt the cross-model review practices: it records the commit it reviewed, edits nothing but the review log, says for each blocking finding whether its reproduction was run or only reasoned, and tells the lead when it ran on the fallback model.
- In the sidebar, a child thread row shows a small mark for the maker of the model the thread runs on: a Claude mark or an OpenAI mark. Top-level threads get no mark. The mark is shown at launch without opening the thread.

Out of scope: falling back during a running review on rate limits or outages (decided with the user); marks on top-level threads (decided with the user); any other role's model.

## Capabilities

### New Capabilities

- `sidebar-model-mark`: the mark on a child thread row that shows which vendor's model the thread runs on.

### Modified Capabilities

- `role-models`: the reviewer runs on GPT-6.2 Sol with an Opus fallback; only the other roles run through `claude-bridge`.
- `review-gate`: the pull request must be a draft to enter review and must be ready to enter monitor.
- `role-instructions`: the lead marks the pull request ready only after review; the reviewer pins the reviewed commit, edits only the review log, states its reproduction evidence and reports a fallback.

## Impact

- Plugin: `plugins/lifecycle/roles.json` (reviewer model and fallback), `plugins/lifecycle/src/roles.ts` (role table with an optional fallback), `plugins/lifecycle/extensions/lifecycle.ts` (fallback when the reviewer's model is set; review and monitor gates), `plugins/lifecycle/src/gates.ts` (draft checks), `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/reviewer.md`.
- App: `packages/catalogs/src/types.ts` and `packages/pi-sdk-driver/src/session-supervisor.ts` (the session list carries the last model provider read from the session file), `apps/desktop/electron/application/app-store-utils.ts` (session record falls back to it), `apps/desktop/src/features/threads/sidebar.tsx` and its styles (the mark), a new small mapping module for provider to mark.
- Tests: `plugins/lifecycle/test/roles.test.ts`, `gates.test.ts`, `prompts.test.ts`, new `plugins/lifecycle/test/lifecycle-model-fallback.test.ts`; new `apps/desktop/tests/unit/model-mark.spec.ts`; new `apps/desktop/tests/core/sidebar-model-mark.spec.ts` with a `test:core:sidebar-model-mark` script in `apps/desktop/package.json`.
- Usage: reviews count against the ChatGPT plan's Codex limits instead of the Claude plan.
