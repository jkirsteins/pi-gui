## Why

Lifecycle setup failed in a project with a Husky pre-commit hook that runs `prettier --check`. Then the agent went on with the user's request without the lifecycle. Four problems caused this:

- Our own `AGENTS.md` section is not Prettier-clean. It has no blank line before `<!-- lifecycle:end -->`, and Prettier wants one. The project's file was Prettier-clean before the setup touched it.
- When `git commit` fails, the setup leaves its files written and staged. A retry then stops in the preflight ("these files have uncommitted changes"). The user must clean up by hand.
- A project's hooks can reject the commit for reasons that have nothing to do with the setup files (type checks, tests). The user has no way to commit the setup anyway, except by hand.
- After any setup failure, the run goes on. The agent only gets a prompt section asking it to report the failure, and it can ignore that and start on the task without the lifecycle.

## What Changes

- The lifecycle section gets a blank line before its end marker, so Prettier accepts the generated `AGENTS.md`, both when it is new and when the section is appended to a Prettier-clean file.
- When the setup commit fails, the setup undoes everything it wrote and staged. The checkout is exactly as before. The report shows the commit's output. A retry works.
- After any setup failure, the thread enters a "setup failed" state. The status line reads "Lifecycle setup failed: <what failed>". A recovery card holds the run with "Retry setup", "Commit without hooks" (only after a commit failure that was undone), and "Continue without the lifecycle". The agent works on the request only after a recovery succeeds or the user clicks "Continue without the lifecycle".
- Closing the recovery card is not an opt-out. The run is aborted before the model gets a turn, every tool except `lifecycle_setup` is blocked, and the next message shows the card again.
- The `lifecycle_setup` tool uses the same recovery card. When the setup still failed, its result tells the agent to stop, report the failure and the recovery steps, and wait for the user. Without a UI, there is no card and hooks are never skipped.

## Capabilities

### New Capabilities

### Modified Capabilities

- `lifecycle-setup`: the generated section is Prettier-clean; a failed setup commit is undone; a failed setup holds the thread until the user recovers or opts out.

## Impact

- `plugins/lifecycle/src/setup.ts`: `LIFECYCLE_SECTION`, rollback after a failed commit, a `skipHooks` input, a `rolledBack` result field, the recovery card texts.
- `plugins/lifecycle/extensions/lifecycle.ts`: a per-thread setup failure state, a recovery helper used by `offerSetup`, by later runs and by the `lifecycle_setup` tool, the status line, the run abort and the tool block.
- Tests: `plugins/lifecycle/test/lifecycle-setup.test.ts`, `plugins/lifecycle/test/lifecycle-setup-offer.test.ts`, `apps/desktop/tests/core/lifecycle-setup-offer.spec.ts`.
- Out of scope: TASK-150, TASK-152, TASK-343, TASK-180, and the current staged state in the user's ragetetris project.
