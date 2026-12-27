## Why

Two things about the base branch are handled outside the merge queue today, by agents on a 10-minute timer:

- A task whose pull request conflicts with the base cannot join the queue. Its PR Babysitter must first notice the conflict on its next wake-up, merge the base in, run the local checks and wait for CI.
- A task whose merge is already approved (Merge on "Lead decides", or an epic's standing approval) joins only when a lead or babysitter turn happens to end while the pull request is green. On 2026-12-27 pull request #273 was green for five minutes between two babysitter ticks, then the base moved and it conflicted. It never joined.

The user decided: the merge queue is the only place that brings a branch up to date with its base, conflicts included, and an update runs no local checks, because CI on the pushed commit is the check.

No backlog task is linked; the user asked for this change directly.

## What Changes

- A pull request counts as ready when it is open, not a draft and every check passed. A conflict with the base no longer makes it not ready.
- A merge that is already approved joins the queue as soon as the pull request is open and not a draft, before its checks pass. The queue holds it as "Waiting for its checks to pass" and looks every 30 seconds.
- The queue's update step is the only place the base is merged in. The PR Babysitter merges the base only when the lead passes on the queue's update message, also for conflicts.
- A queue update runs no local checks: merge, resolve conflicts, push.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-stages`: the readiness rule drops the conflict condition.
- `merge-queue`: a conflicting head is updated like any head that lacks the base tip; the update message says to run no local checks.
- `lead-decisions`: a lead-decided merge joins the queue when the pull request is open and not a draft.
- `epic-workflow`: a workflow lead's standing approval joins the queue when the pull request is open and not a draft.
- `role-instructions`: the babysitter merges the base only for the queue's update, with no local checks.
