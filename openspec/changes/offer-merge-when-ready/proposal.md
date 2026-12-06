## Why

In the monitor stage the lead says in prose "I won't merge until you tell me to in this thread", and the user has to type "merge". The decision is a yes or no that the app can already detect is due (the lead is renamed "[Ready]" when its pull request is mergeable and green), so it should be a question card with a button, raised by code instead of depending on the lead to ask. TASK-142.

## What Changes

- When a lead's turn settles in the monitor stage and the merge readiness check finds the pull request ready, the lifecycle plugin shows a question card "PR #<n> is ready. Merge it?" with the options Merge and Not yet. The lead is not told to ask.
- Merge adds a visible `merge-approved` message to the lead's thread and starts a turn with it, so the lead runs its existing merge steps (re-check, merge commit, update the primary checkout, set_stage done).
- Not yet and Dismiss do nothing. The card is offered again the next time a lead turn settles while the pull request is still ready.
- A new run in the lead's thread (a typed message, a worker's report) closes an open merge card first, so a stale card never sits next to a newer conversation.
- The lead prompt's Monitor section gains one line: the app shows a merge card, so do not ask in prose whether to merge; a `merge-approved` message is the user telling it to merge; typing "merge" still works. Nothing is removed: the old prompt never told the lead to ask in prose ("I won't merge until you tell me to" was the model's own wording), so the new line is what stops it.

## Capabilities

### New Capabilities

### Modified Capabilities

- `task-stages`: adds the merge card offered when a monitor-stage lead's pull request is ready.
- `role-instructions`: the lead's Monitor instructions treat the merge card as the user's go-ahead and stop asking in prose.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts` (the existing `agent_settled` handler, a new `agent_start` handler), `plugins/lifecycle/src/merge-ready.ts` (also reads the pull request number).
- `plugins/lifecycle/prompts/lead.md` Monitor section.
- New tests: `plugins/lifecycle/test/lifecycle-merge-card.test.ts`, `apps/desktop/tests/core/merge-card.spec.ts`; an added case in `plugins/lifecycle/test/prompts.test.ts`.
- No app (Electron) code changes: cards, the abort signal and displayed extension messages already work (see design.md, spike).
- Touches the same `agent_settled` handler as TASK-70 (`offer-archive-on-done`, PR #19); whichever merges second resolves the conflict by merging `jk`.
