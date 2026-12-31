## Why

The role instructions ask for the same long checks again and again. The implementer runs whole-repo suites after each scenario. The PR Babysitter runs every scenario check after almost every push. Roles run a flaky test in a loop. In one measured task the lead asked for 7 checks again after only spec files had changed, and the user had to stop it.

Backlog task: TASK-431.2.

## What Changes

- No role runs tests or scenario checks because of a change that touches only files under `openspec/`.
- The lead never asks a worker to run checks that a gate will run.
- The implementer runs whole-repo suites once, before it reports to the lead. It runs them again only if the code changed since.
- The PR Babysitter runs the scenario checks once after a code fix it pushes, and not after any other push.
- A failing test outside the task's own work runs at most twice in total on the same code. The second run tells a flaky test from a broken one. For a CI failure, the second run is one re-run of the failed jobs.
- The lead finds or files a backlog task for a flaky test without a card. That task skips the test in a separate change, and then fixes it.

Only instructions, their tests and their spec change. The gates, the scope check, the record of check runs, the merge queue and CI stay as they are.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: when each role runs checks, and what a role does with a failing test outside the task's own work.

## Impact

- `plugins/lifecycle/prompts/`: `always.md`, `lead.md`, `lead-backlog.md`, `implementer.md`, `babysitter.md`
- `plugins/lifecycle/test/prompts.test.ts`
