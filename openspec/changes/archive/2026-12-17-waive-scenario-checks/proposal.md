## Why

Slow or flaky local tests keep tasks stuck in the build and review loop, and force reruns. The user needs an escape hatch: say "wrap up" once, and the task stops running tests locally and goes on to merge as normal. GitHub CI still runs and still has to pass.

## What Changes

- New lead-only tool `waive_checks`. It asks the user on a confirm card. Only the user's confirm records the waiver. A declined or closed card, a typed reply, a stopped run, or a call by any other role changes nothing. A worker's call shows no card.
- The task state records the waiver: by the user, the stage it was given in, and the time. It lasts for the rest of the task.
- With a waiver, the lifecycle runs no scenario check command: not in the gate into pr, not in the gate into monitor, not in `check_gate`, and not in `amend_contract`. The gate reply says the checks were waived. Every other gate part still runs: committed and pushed, pull request open, draft or ready, the review log, the spec fingerprint, and the independent model checks.
- A scenario check that is running in any thread of the task when the waiver is recorded is killed within a few seconds, and it counts as waived.
- The Task state message that every thread of the task gets names the waiver. The shared rules, the lead, the implementer and the babysitter instructions say: with a waiver, run no tests locally.
- The merge card and the Done card of a merged pull request say the local checks were waived.

Not changing: GitHub CI and how its result blocks the merge, the review stage and its fix rounds, how merging works, and the rescue hatch for stuck tasks (backlog TASK-366).

## Capabilities

### New Capabilities

- `check-waiver`: the user waives the task's local scenario checks on a card, the lifecycle then runs none, every thread is told, and the end-of-task cards say so.

### Modified Capabilities

None.

## Impact

- `plugins/lifecycle/src/state.ts`: new `checksWaived` field.
- `plugins/lifecycle/src/gates.ts`: `runChecks` honours a waiver, before and during each command.
- `plugins/lifecycle/src/card-body.ts`: the waiver line.
- `plugins/lifecycle/extensions/lifecycle.ts`: the `waive_checks` tool, the waiver in `scriptGate`, `amend_contract`, the Task state block, the cards, and the final state write of `set_stage`.
- `plugins/lifecycle/prompts/always.md`, `lead.md`, `implementer.md`, `babysitter.md`.
