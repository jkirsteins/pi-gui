# The merge queue owns the base branch

## Intent

One entry point for everything that follows from "the base branch moved": the merge queue. The queue already knows the base tip and looks every 30 seconds. Agents on a 10-minute timer should not also watch for conflicts or for the moment a pull request turns green.

## Goals

- A task with an approved merge is in the queue from the moment its pull request is open and not a draft. Nothing depends on an agent's timer.
- A conflict with the base is resolved in the queue's update step, at the head, and nowhere else.
- An update with the base runs no local checks. CI on the pushed commit is the check, and the queue waits for it.

## Non-goals

- The queue does not run git itself. The lead and its babysitter still do the update and the merge on the queue's messages.
- "Ask me" merges: the merge card still appears only when a lead or babysitter turn ends. That delay is before the user's own decision.
- Batching or speculative checks.

## Anti-goals

- No pull request may be merged on checks that ran before its last update with the base. The queue's rule stays: merge only the commit CI passed on, with the base tip it was tested against.
- A task must not be merged without an approval: joining early needs the same approval as today (the user's card answer, the lead's decision with Merge on "Lead decides", or the epic's standing approval, and no open blocking review finding).

## Approaches

1. The queue owns the base (picked by the user). Readiness ignores conflicts, approved merges join early, the babysitter stops touching the base.
2. Keep conflicts with the babysitter and add a faster timer. Two entry points stay, and the queue may still meet a conflict at the head.
3. The queue runs `gh pr update-branch` and the merge itself. Fastest for clean updates, but the queue then edits branches; left for later.

## Decisions

1. Readiness rule (`isMergeReady` in `plugins/lifecycle/src/merge-ready.ts`): open, not a draft, every reported check finished as success, neutral or skipped. `mergeable` is no longer read. The "[Ready]" title tag, the merge card and the queue's "green" all use this rule.
2. Early join (`settleMonitor` in `plugins/lifecycle/extensions/lifecycle.ts`): for a workflow lead and for a lead whose Merge is "Lead decides", the join needs the pull request open and not a draft (new field `open` of `refreshMergeReady`'s result), not `ready`. The other conditions stay: not declined, no open blocking finding, no approval by the user already saved.
3. The lead's decision entry for an early join reads: what "Approved PR #<n> for merge by the lead's decision"; why "PR #<n> is open, not a draft and has no open blocking finding. The merge queue merges it only when every check passed on a commit that holds the latest base."
4. Queue head: unchanged code path. With decision 1 a conflicting task whose checks passed is green, so it can become the head; it lacks the base tip, so it goes to "Updating the branch" and its lead gets the update message.
5. Update message (`updateMessage` in `apps/desktop/electron/merge-queue/merge-queue-owner.ts`) adds: "Run no local checks: CI on the pushed commit is the check."
6. A head ejected because the update took more than 30 minutes is green by decision 1, so it rejoins at the back on the next pass and is asked again when it is the head. Three ejects in a row pause the lane, as today. This keeps the retry inside the queue.
7. Babysitter instructions (`plugins/lifecycle/prompts/babysitter.md`): step 3 "Branch" merges the base only when the lead passes on the merge queue's update, resolves conflicts, pushes, runs no local checks, and says never to merge the base at any other time, also not for conflicts. Step 6 "Ready" drops "the branch has no conflicts". The rule about re-running checks after a push excepts the queue's update.
8. Lead instructions (`plugins/lifecycle/prompts/lead.md`, Merge section): the update bullet says "with no local checks: CI on the pushed commit is the check", and one new line says a conflict with the base is fixed only on the queue's update message.

## Known edge

GitHub starts no pull request workflow while the pull request conflicts with its base. A fix pushed in that state has no checks, which counts as passed, so the task is green. CI first runs after the queue's update. If it fails there, the head's failed runs are re-run once and the task is then ejected to "Fixing CI", as today.

## Left to the builder

- Exact test names and the wording of the instruction lines beyond the quoted parts.
