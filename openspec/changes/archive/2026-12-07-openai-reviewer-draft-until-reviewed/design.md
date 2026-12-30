## Context

- `plugins/lifecycle/roles.json` maps each role to one model; `resolveRole` in `src/roles.ts` splits it into provider and model id. The model is set once, in `assignRole` in `extensions/lifecycle.ts`, with `ctx.modelRegistry.find` and `pi.setModel`. Today a missing model, or `pi.setModel` returning `false` (pi's documented result when the provider has no credentials), blocks the thread.
- Stage gates live in `src/gates.ts` and are wired in `extensions/lifecycle.ts` (`case "review"`: `pushedState`; `case "monitor"`: `reviewClear` plus `pushedState`). `pushedState` already runs `gh pr view --json number,state,isDraft,url` but ignores `isDraft`.
- The sidebar row (`apps/desktop/src/features/threads/sidebar.tsx`) has `thread.session.config.provider` only for sessions this app run has opened: `SessionRecord.config` comes from an in-memory map filled by session events. Sessions listed at launch from `SessionManager.list` carry no model, so without more work a child thread shows no mark until it is opened.

Checked before design:

- `pi -p --mode json --model openai-codex/gpt-6.2-sol --thinking high` answered, and the response named provider `openai-codex`, model `gpt-6.2-sol`. The same works with the pi copy in pi-gui's dependencies (`node_modules/@earendil-works/pi-coding-agent/dist/cli.js`, version 1.8.0), on this machine's existing ChatGPT sign-in. So no new sign-in is needed here.
- `SessionManager` has `appendModelChange(provider, modelId)`, so tests can seed a session's model, and a session file records each selection as a `model_change` entry.

## Goals / Non-Goals

**Goals:**

- One place decides the reviewer's fallback: the role table.
- The draft rule is enforced by the gates, not only by the lead's instructions.

**Non-Goals:**

- No routing model and no switch during a running review.
- No change to how the lead or other workers pick models.

## Decisions

1. **Role table gets an optional `fallback`.** `roles.json`: `"reviewer": { "model": "openai-codex/gpt-6.2-sol", "effort": "high", "fallback": "claude-bridge/claude-opus-5-5" }`. `resolveRole` also returns the fallback's provider and model id when present. Alternative considered: hard-coding the fallback in `lifecycle.ts`. Rejected, since the table is already the single source for models.
2. **Fallback in `assignRole`.** Try the primary (`find`, then `setModel`). If that fails and a fallback exists, try the fallback the same way. On success with the fallback, send one displayed custom message (`customType: "lifecycle-model-fallback"`, `display: true`, no new turn) naming both models and how to restore the primary (`/login openai-codex`). If both fail, block with an error naming both. Effort and session name are applied as today.
3. **Draft checks as two gate functions.** `gates.ts` gets `reviewEntry(root, exec)` (= `pushedState` + pull request is a draft) and `monitorEntry(root, exec)` (= `reviewClear` + `pushedState` + pull request is not a draft). `lifecycle.ts` calls these for `review` and `monitor`. Tests call the same functions with a fake `exec`. `isDraft` that is not a boolean fails both. Alternative considered: enforcing only in the prompt. Rejected, because the PR stage already said "mark ready" and the lead followed it.
4. **Prompt order at the end of review:** archive the change, commit, push, `gh pr ready`, `set_stage monitor`. Marking ready last means GitHub reviewers and the merge card see the final branch.
5. **Reviewer prompt additions** follow the research summary below. The reviewer already reports only P0/P1-like BLOCKING findings with reproduction and skips style. Added: pin `gh pr view --json headRefOid` at the top of the review log; edit nothing but the review log; say "run" (command + result) or "reasoned" per BLOCKING finding; name the fallback model in the report if the thread says so.
6. **Model in the session list.** The catalog entry (`packages/catalogs/src/types.ts` `SessionCatalogEntry`) gets an optional `provider`. `session-supervisor.ts` fills it when it lists a session, from the last `model_change` entry in the session file, and keeps it when the file is unchanged. The desktop session record uses `sessionConfigBySession` first and the catalog provider second. Alternative considered: opening every child session at launch. Rejected as far more expensive.
7. **The mark.** A pure function `modelMark(provider): "claude" | "openai" | undefined` in a new `apps/desktop/src/features/threads/model-mark.ts`. The row renders a 12px monochrome SVG in `session-row__trailing` with `role="img"` and `aria-label` "Claude model" / "OpenAI model", only when the row is a child. It uses `currentColor` so it follows the theme. The glyphs are simple, recognisable marks drawn for this app, not copied logo files.
8. **Core test.** New `apps/desktop/tests/core/sidebar-model-mark.spec.ts` and the script `test:core:sidebar-model-mark`, shaped like `test:core:sidebar-hierarchy`. Launch scenario: seed sessions with `appendModelChange` and nest them through `orchestrationChildren`. Live scenario: seed an agent dir with `models.json` providers named `anthropic` and `openai` (scripted models), select the child, switch the model in the composer picker, and check the row.

Research summary (Codex CLI web search, 2026-12-06; sources: OpenAI Codex review rubric and docs, OpenAI model selection guide, team reports from Souvanlasy and Sno, arXiv 2607.21656):

- OpenAI starts general work on GPT-6.2 Sol and recommends `high` reasoning for reviewers. Astra costs about 4x and is for demanding engineering.
- Report only new P0/P1 defects caused by the diff; leave out style and nitpicks; require the triggering input, expected vs actual behaviour and evidence; an empty result is valid.
- Give the spec and acceptance criteria and review one fixed commit; cap fix rounds and escalate to a human.
- Cross-model review catches state, race, locking and migration bugs; its pitfalls are over-flagging and disputes over unstated house style. Having the reviewer rewrite code lowered quality, so findings stay separate from fixes.
- An unavailable reviewer must never count as an approval; fall back explicitly and record it.

## Risks / Trade-offs

- [ChatGPT plan Codex limits run out mid-review] -> the review fails visibly in the reviewer thread. The lead sees no report and can message the reviewer again later, or the user can switch the reviewer's model. A mid-review fallback is out of scope by the user's decision.
- [GPT reviewer over-flags or argues style] -> the existing BLOCKING definition limits blocking findings to scenario breaks, reproduced bugs, security and written repo rules. Everything else is a NOTE, and the fix rounds are capped at 2.
- [Reading the last `model_change` per session at sync costs time on large histories] -> read only when the file's size or mtime changed since the last sync, and keep the previous value otherwise.
- [A PR marked ready by hand before review] -> the review gate fails with `gh pr ready --undo`, which the lead runs.
