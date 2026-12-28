## Why

PR #16 of `jkirsteins/garbage-stack` was approved for merge and never moved. Its only check, the commit status "Vercel", failed with "Deployment rate limited - retry in 24 hours". GitHub does not require that check. Three things went wrong:

- The queue counts every check as blocking, so the task was never green.
- A red task whose branch is up to date is never picked, re-run or ejected. It waits with no message.
- The lead told the PR Babysitter not to push a commit to re-run the check, and the babysitter only reported "No change".

## What Changes

- Only the checks GitHub requires for the base branch block a merge. One rule feeds the merge queue, the ready state and the "[CI]" mark. **BREAKING** for a repository that requires no check: the queue no longer waits for its CI.
- A required check that GitHub has not reported counts as pending, never as passed. The rule "an empty check list passes after 2 minutes" is removed.
- A waiting, up-to-date task with a failed required check, or with required checks that do not end for 60 minutes, is sent to fixing CI at once, with a message that names the check. This does not hold up green tasks and does not count toward the pause.
- The PR Babysitter recovers alone from a failure that needs only a new run. It waits for the stated window, re-runs the check or pushes an empty commit, and asks the user only after 3 tries. It leaves optional checks alone while the task is in the queue.
- The lead no longer forbids such a re-run.
- The babysitter records the retry in a small file. The queue reads it: the row says "Waiting to retry Vercel", and that eject does not count toward the 3-eject pause.
- A live check tests the prompt changes on the real role models.

Not in this change: waking the babysitter the moment a check fails (TASK-502.3), a general eval framework, settings of Vercel or garbage-stack, the order of the queue, the merge steps, and who approves a merge.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `merge-queue`: required checks only, no silent waiting, retry text, ejects that do not count.
- `task-stages`: the readiness rule and the checks-pending rule use required checks.
- `role-instructions`: the babysitter's retry rules, and the lead does not forbid a re-run.
- `lead-decisions`: the reason text of an automatic merge approval says "every required check".

## Impact

- `plugins/lifecycle`: `src/merge-ready.ts`, a new `src/check-retries.ts`, `extensions/lifecycle.ts` (one text), `prompts/babysitter.md`, `prompts/lead.md`, `prompts/workflow-lead.md`, a new live test.
- `apps/desktop`: `electron/merge-queue/`, `contracts/merge-queue.ts`, the host wiring in `electron/application/app-store.ts`.
- The phone apps get the new row text as a string. They need no change.
- GitHub API: one GraphQL query per queued task and pass, at 1 point of the 5,000 per hour.
