# Design

## Context

- `settleMonitor` in `plugins/lifecycle/extensions/lifecycle.ts` offers the merge card only when `refreshMergeReady` returns `ready`. The command `lifecycle-merge-check` runs the same function after each babysitter wake-up.
- `readPr` in `plugins/lifecycle/src/merge-ready.ts` already reads `mergeable` and the required checks. No new `gh` call is needed.
- `isCiPending` is true when the pull request is open, a required check is pending or not reported, and none failed. It is false when the checks cannot be read, because then the list of unfinished checks is empty.

## Decisions

### 1. The new case is "waiting for CI" plus a conflict

`isConflictPending` is true when `isCiPending` holds, `mergeable` is CONFLICTING and the pull request is not a draft. `refreshMergeReady` returns it as `conflictPending`, and `settleMonitor` offers the card on `ready || conflictPending`.

- Failed checks, unreadable checks, drafts and UNKNOWN give no card with no extra code.
- `ready`, `mergeReady`, `ciPending` and the thread names stay as they are.
- The case also holds when some required checks passed and one did not run. Waiting does not help there either. PR #252 is in that state now.
- The branch for a lead that decides its own merge comes first and does not change.
- A subtask lead uses the same call with the same `decisionType`, so its card goes to the workflow thread with no extra code.

### 2. The heading stays

The heading stays "PR #N is ready. Merge it?". The plugin recognises the answer to a card shown again after a restart by this exact text. Notifications, the phone app and the quick answers in the sidebar show it too. Another heading would add a second form to all of them.

The cost: places that show only the heading do not show the conflict. These are the sidebar quick answer, the small card at the message box and the notification. The open question in the thread shows the full body. A Merge answer without reading the sentence is safe, because the queue merges only after the required checks pass.

### 3. The sentence stands before the summary

The heading says "is ready", so the body corrects it first. The summary can end with screenshots, and a sentence below them is easy to miss. The order is: the pull request link, the sentence, the summary, and then the lines that exist today.

### 4. The prompts do not change

`lead.md` and `workflow-lead.md` say that the card shows when the pull request is ready. That stays true. `lead.md` also says that a conflict is not a blocker and that the task joins the queue with it. This change makes that line work.

## Spikes

All ran on 2027-01-01 in the scratch folder, outside the worktree.

- Live GitHub data, read with `checksArgs` and `readPr`: PR #327 and PR #334 are open, not drafts and CONFLICTING. All 5 required checks are missing and none failed, and `isCiPending` is true. So the rule matches the stuck pull requests.
- GitHub answered UNKNOWN for PR #334 and CONFLICTING when asked again later. So the next re-check finds the conflict.
- The merge queue: a test with the real queue owner joined a CONFLICTING pull request with one required check not reported. The first pass made it the head at updating and sent one update message. After a new head that holds the base, it stayed at checks while the check ran. It went to merging only after the check passed.
- The plugin: a copy with this change and the two new tests. They pass with the change and fail without it. Of the 41 tests in the five test files about the merge card, one fails: the old assertion in `lead-decisions.test.ts` that this change reverses.
- A card shown again: the answer to this card, sent as the app's message after a restart, joins the queue. That code asks only whether the pull request is open.
- Only `lifecycle.ts` parses the heading. The app does not.

## Review bar

- The checks prove when the card shows, its exact text and type, and that a Merge answer records the approval and emits the join. They use a fake `gh` and a fake `pi`.
- They do not prove how the app draws the card, how it takes a subtask's card to the workflow thread, or what the queue does next. Existing tests cover these for a ready pull request, and this change does not touch that code. The queue with a conflict and no reported check is shown by the spike only.

## Risks / Trade-offs

- After "Not yet" the card shows again at the next re-check, as it does today for a ready pull request. TASK-568 is about that.
- A card that is open stays open when a check fails later, as today. The queue does not merge then.
