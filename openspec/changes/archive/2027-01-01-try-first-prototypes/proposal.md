## Why

The user often wants to try a look or an effect before deciding to keep it. The lifecycle has no rule for that. In the case that started this task, the user had played a TestFlight build in review and asked for grey garbage, larger names and a stronger slam effect. The lead reopened the design at once. So the user would pay for a contract, tests and a review of something they might drop.

This is repeatable. That lead's conversation was replayed up to the user's message. With today's instructions the lead reopened the design in 3 of 3 runs, with no question and no prototype. With the new instructions it started a prototype in 3 of 3 runs, and the design stayed closed.

Without that earlier conversation, today's lead often starts a helper by itself. Gaps remain there too:

- It starts the work without asking, also when the user did not ask to try it first.
- A helper's rules say "do not commit, do not push", so a build from a pushed branch goes against them.
- A task in the merge queue stays in it during the trial, so it can merge before the user decides.
- Nothing says what keep, change and drop mean, and the helper has no fixed name in the thread list.

## What Changes

- The lead starts a prototype when the user wants to try something first. It proposes one when a change can only be judged by seeing or feeling it. Clear fixes and bug reports go the normal way.
- This works in every stage from discuss to Merge. The stage and the approved contract stay as they are until the user decides.
- A helper builds the prototype in its own clone, on its own branch. The thread list shows it as `Prototype: <short name>` until it reports.
- The user picks "Keep it", "Change it" or "Drop it". Only a kept change goes into the contract, and its code goes through the normal build, tests and review.
- In Merge, the task first leaves the merge queue and its pull request becomes a draft.
- A new command checks this with the real lead model. It runs by hand and in this task's gates, not in CI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: the lead's rules for prototypes, the helper's rules for building one, and the exception in the shared rules.

## Impact

- `plugins/lifecycle/prompts/`: `lead.md`, `helper.md`, `always.md`.
- `plugins/lifecycle/test/prompts.test.ts`, and the new `plugins/lifecycle/test/live/try-first.live.mjs` with `try-first/tools.ts`.
- Not changed: stages, gates, roles, tools, cards and the app. Prototype branches are not cleaned up automatically.
