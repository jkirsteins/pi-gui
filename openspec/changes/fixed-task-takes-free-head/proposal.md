## Why

When a task fails at the head of the merge queue, it leaves the head and gets fixed. Today it comes back only after its checks are green. So the fix first runs CI on a commit without the latest base. Then the task takes the head, takes in the base and runs CI again. The first run is wasted when the base moved, also when nobody else is in the queue.

This happened on 2027-01-01 to PR #327. Its fix was pushed about 10:01. The queue was free from 10:05, but the task still waited for its first CI run to end.

## What Changes

- A fixed task takes the head at once when the head is free and no other task is ready. A fixed task is an ejected task with a new pushed commit.
- At the head it takes in the base first, as today. The push of that update cancels the CI run that is no longer useful.
- A ready task still goes first. The pause after 3 ejects and all time limits stay.
- The queue stores the commit that failed, so the rule also works after a restart.
- The eject message, the lead's prompt and the PR Babysitter's prompt say that a fix is pushed complete, in one push. Such a push can now go straight to the head.
- New tests play the same events through the old and the new rule and compare them. A live check covers the prompt changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `merge-queue`: which task takes the head, and what the eject message says.
- `role-instructions`: the lead and the PR Babysitter push a complete fix in one push.

## Impact

- `apps/desktop/electron/merge-queue/merge-queue-owner.ts` and `merge-queue-store.ts`, `apps/desktop/contracts/merge-queue.ts`.
- `plugins/lifecycle/prompts/lead.md` and `babysitter.md`.
- Tests: `merge-queue.spec.ts`, the new `merge-queue-compare.spec.ts`, `prompts.test.ts` and `check-retries.live.mjs`.
- `merge-queue.json` gets one optional field. Old files load.
- Not changed: the app's screens, the merge card, the approval and the merge itself.
