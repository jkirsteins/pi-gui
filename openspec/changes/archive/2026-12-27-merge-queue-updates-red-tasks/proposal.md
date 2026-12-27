## Why

On 2026-12-27 pull requests #260 and #277 were in the merge queue and never moved. Their "pnpm check" was red because of a fault on the base branch that was already fixed there, so only an update with the base could make it pass. But the queue made a task the head, and updated it, only after its checks were green. Neither the queue nor the PR Babysitter, which may not merge the base in, could end the wait.

The rows also did not say what was wrong: they read "Waiting for its checks to pass" and "checks not passing", with no check name, no progress, and no sign of whether an update was under way.

No backlog task is linked; the user asked for this change directly.

## What Changes

- When no waiting task of a lane is green, the first waiting task whose branch is behind its base becomes the head and is updated. A green task still goes first. A red task that already holds the base tip stays waiting for its PR Babysitter.
- The queue records each task's checks in every pass: how many, how many ended, which failed.
- A waiting task's row names the failed checks, or shows how many checks ended. A head at checks shows how many checks ended.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `merge-queue`: the head rule, the texts of a waiting task and of a head at checks, and the recorded checks.

## Impact

- `apps/desktop/electron/merge-queue/merge-queue-owner.ts`, `merge-queue-store.ts`, `apps/desktop/contracts/merge-queue.ts`, `plugins/lifecycle/src/merge-ready.ts`.
- The phone shows the new texts with no new build: it shows the step text the desktop sends.
- A red task that is behind its base costs one update and one CI run to find out that its fault is its own; it is then ejected to fixing like any head whose checks fail.
