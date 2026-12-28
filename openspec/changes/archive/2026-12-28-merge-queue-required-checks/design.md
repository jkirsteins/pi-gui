## Context

`plugins/lifecycle/src/merge-ready.ts` holds the readiness rules, and both the lifecycle plugin and the queue (`apps/desktop/electron/merge-queue/merge-queue-owner.ts`) use them. They count every entry of `statusCheckRollup`. `runLane` picks a waiting task only when it is green or behind its base, so a red, up-to-date task is never touched. The user confirmed: only required checks block, no silent waiting, the babysitter recovers alone, such an eject does not count toward the pause, and the row says what it waits for.

## Goals / Non-Goals

**Goals:** the behaviour in the proposal, with one rule for "which checks block", and prompt changes proven on the real models.

**Non-Goals:** the list in the proposal. Also no guessing of the failure cause in the queue: only the babysitter judges it.

## Decisions

### 1. Data source: one GraphQL query

`gh pr view` has no field for required checks. One `gh api graphql --paginate --slurp` query returns the state, draft, mergeable, base, head, the head commit's checks with `isRequired(pullRequestNumber:)`, and the required names from `baseRef`. It is tested against real pull requests and costs 1 point. The working query is in the scratch folder, `gql/q.graphql`.

The required names are the union of three fields, because none is complete everywhere:

| Repository | `rules` | `refUpdateRule` | `branchProtectionRule` |
| --- | --- | --- | --- |
| pi-gui (`jk`) | 4 names | null | null |
| cli/cli, vscode, kubernetes | none | all names | null (needs admin) |
| electron | 9 names | 6 names | null |
| garbage-stack (`main`) | none | null | null |

- The query replaces the queue's `gh pr view` call. The plugin keeps `gh pr view --json number,state,isDraft,url,baseRefName` to find the pull request of the worktree, then runs the query.
- `gh` exits 1 when the answer has an error, for example for a pull request that does not exist. Any non-zero exit counts as unreadable: not ready, and the queue keeps the task where it is.
- Not chosen: `gh pr checks --required`. It exits 1 both for "none required" and for "a required check failed", and it does not list a missing check. The babysitter may use it, because a model reads the text.
- Not chosen: the REST rules endpoint. It does not show classic protection to a non-admin.

### 2. Matching rule

- A reported check blocks when `isRequired` is true. GitHub decides this, with the app that must report it.
- A required name with no `isRequired` check of that name is missing, and counts as pending. So a check with the right name from the wrong app does not pass.
- With several checks of one name, each one must pass, as now.
- The outcome keeps its shape (`result`, `failed`, `total`, `done`) and gains `missing`. `total` counts the required checks with the missing ones.

The 2 minute grace existed because an empty list could mean "not reported yet". The required names answer that now, so the grace is removed.

### 3. No silent waiting

At the start of `runLane`, before the pause check, each waiting task that holds the base tip is sent to fixing CI when a required check failed, or when its checks did not end for 60 minutes on one head commit.

- It needs one `compare` call per red or pending waiting task and pass, and the base tip once per lane.
- It does not try a re-run first. The babysitter does that, and the lane goes on.
- Not chosen: to make the red task the head. It would hold up green tasks for up to 60 minutes.
- It does not count toward the pause. The count shows that heads fail one after the other, which points to a broken base. Without this rule, three red tasks that join together would pause the lane and stop the green ones.
- The 60 minute rule closes a gap this change would open: a required check that is never reported counted as passed before, and would now wait for ever.
- A red task that is behind its base waits as before, because the update may fix it.

New optional keys of an entry: `pendingHead` and `pendingSince` (when the unfinished checks of that commit were first seen; reset at start, like `stepSince`), `ejectCounted` and `retrying` (the names of the covered checks). They are optional, so an old `merge-queue.json` loads and the version stays 1.

### 4. Who says that a failure needs only a new run

The babysitter, in `.pi-gui/bundled-plugins/lifecycle/check-retries.json`, outside git, next to `state.json`:

```json
{ "Vercel": { "head": "<sha>", "retryAt": "2026-12-29T15:29:48Z", "tries": 0, "reason": "rate limit" } }
```

`src/check-retries.ts` reads it for the queue. The same file keeps the try count across wake-ups, so there is no second store.

| Case | Result |
| --- | --- |
| No record, or the babysitter is slow | The eject counts, the row says "Fixing CI". When the record comes, the eject is taken off the count, and a pause it caused ends. |
| The record is wrong (a real failure) | The row and the message still name the failed check, and the check still blocks the merge. After 3 tries the user is asked. Only the pause is weaker. |
| A new commit | The record's `head` no longer matches, so it does nothing. |
| A real failure next to a rate limit | Not every failed check is covered, so the eject counts. |

Not chosen: to look for "rate limit" in the check's description. The words differ per service, and logs are not in the check data.

`ejectCounted` marks an entry whose eject is in the lane's count. A merge or a Resume clears it on every entry of the lane, so an old eject is never taken off a new count.

### 5. Retry window, tries and re-checks

- `retryAt` is the failure time plus the stated window. For a commit status the time is its `created_at`. With no window it is now.
- The limit is 3 new runs. The count stays until the check passes, also across new commits.
- An empty commit changes no code, so the babysitter does not run the scenarios' checks after it.
- A fixing task is outside the lane, so the 60 minute limit does not run during a 24 hour window. When the check passes, the task rejoins at the back. If its base moved, the queue asks for the update, and that push may hit the limit again. This loop is accepted; each round names the check.

### 6. Optional checks

The babysitter re-runs a failed optional check only while the task is not in the queue, because a push at the head starts all checks again. It reads `mergeApproval` in the task's `state.json`. The plugin writes it when the task joins and removes it when the task leaves, so it is also right for a fixing task.

### 7. Prompt changes

Tested as written here. `babysitter.md`:

```diff
@@ -9,18 +9,30 @@
 1. State. `gh pr view --json state,mergeable,isDraft,reviewDecision`. If the pull request is merged or closed: stop your scheduled task (`update_scheduled_task`), report to the lead, and stop.
 2. Unpushed work. If the worktree has uncommitted changes or commits not on the remote, commit and push them.
 3. Branch. Only when the lead passes on the merge queue's update (the task is at the head of the merge queue): merge the base branch into this branch, resolve the conflicts and push. Run no local checks for this update: GitHub CI on the pushed commit is the check, and the merge queue waits for it. An update the queue asked for is finished also after the task left the head. Never merge the base branch in at any other time, also not for conflicts: the merge queue asks for the update once, when the task is at the head. Never rebase, never force-push.
-4. CI. `gh pr checks`. For a failing check, read its logs, fix the cause, push. At most 3 attempts per distinct failure; then stop and ask the user. If the repository reports no checks at all, this step passes; say so in your report.
+4. CI. `gh pr checks`. If the repository reports no checks at all, this step passes; say so in your report. For each failing check:
+   - Required or optional: `gh pr checks --required` lists the checks that block the merge. "no required checks reported" means that every check is optional.
+   - In the merge queue or not: read `.pi-gui/bundled-plugins/lifecycle/state.json` in the worktree. The task is in the merge queue when it has `mergeApproval`. Then leave a failing optional check alone: no push and no re-run for it, because a push starts the queue's checks again.
+   - Find the cause in its logs, or in its description when it has no logs. A cause in the code: fix it and push, at most 3 attempts per distinct failure, then stop and ask the lead to put it to the user. A cause outside the code: follow "A check that needs only a new run". When you are not sure, treat it as a cause in the code.
 5. Review feedback. `gh pr view --comments` and the review threads. Sort each new comment:
    - apply now: mechanical, unambiguous, inside the task's scope;
    - needs a decision: collect these and put them to the user as one question, never guess;
    - out of scope: report it to the lead with `send_message_to_thread`, which offers it to the user.
      Reply on each comment with what you did.
-6. Ready. When checks are green and nothing is open, tell the user the pull request is ready to merge. Keep the scheduled wake-up, at a slower interval.
+6. Ready. When every required check passed and nothing is open, tell the user the pull request is ready to merge. Keep the scheduled wake-up, at a slower interval.
 
+A check that needs only a new run:
+
+- This is a failure that no code change can fix: an account rate limit or quota, or a runner or infrastructure error. You recover from it yourself. Never use it for a failed test, build or lint.
+- Record it in `.pi-gui/bundled-plugins/lifecycle/check-retries.json`, one entry per check: `{"<check name>": {"head": "<full sha of the failed commit>", "retryAt": "<ISO time in UTC>", "tries": <new runs you started so far>, "reason": "<short cause>"}}`. The merge queue reads this file, and it keeps the count between your wake-ups. Keep `tries` when you update an entry, and remove the entry when the check passes.
+- `retryAt` is the end of the window the failure states, counted from the time the check failed. For a commit status that is `created_at` in `gh api repos/{owner}/{repo}/commits/<sha>/statuses`. With no stated window, `retryAt` is now.
+- Before `retryAt`, push nothing for this check. Your next wake-ups look again.
+- From `retryAt` on, add 1 to `tries` and start the new run: `gh run rerun <run id> --failed` for a GitHub Actions run, or else an empty commit (`git commit --allow-empty -m "chore: re-run <check>"`) and a push. One push re-runs every check, so push once for all of them.
+- After 3 tries, start no more runs. Ask the lead once, with `send_message_to_thread`, to put it to the user: the check, the cause and what you tried.
+
 Rules:
 
 - Immediately before every push, run `gh pr view --json state`. If it is merged or closed, push nothing, complete your scheduled task, report to the lead and stop.
-- After anything you push, except the merge queue's update, re-run the scenarios' "Verified by" commands in a Spec task. In a Plan task re-run the repository's checks. Either way a fix cannot break acceptance.
+- After anything you push, except the merge queue's update and an empty commit, re-run the scenarios' "Verified by" commands in a Spec task. In a Plan task re-run the repository's checks. Either way a fix cannot break acceptance.
 - When Task state says the scenario checks are waived, re-run nothing locally after a push. GitHub CI runs the checks.
 - You do the diagnosis, git work and conflict resolution yourself. A fix that changes behaviour goes to the lead with `send_message_to_thread`; the lead hands it to the task's implementer. You never start worker threads.
-- Report to your parent thread with `send_message_to_thread` (find it with `list_threads`; its title starts with a stage in square brackets) whenever the state changes: ready, blocked, merged, closed.
+- Report to your parent thread with `send_message_to_thread` (find it with `list_threads`; its title starts with a stage in square brackets) whenever the state changes: ready, blocked, waiting to re-run a check, merged, closed. When nothing changed since your last report, send no message.
```

`lead.md`:

```diff
@@ -152 +152 @@
-- Start a PR Babysitter (`Role: babysitter | ...`). It keeps the pull request healthy until it is merged or closed and reports to you.
+- Start a PR Babysitter (`Role: babysitter | ...`). It keeps the pull request healthy until it is merged or closed and reports to you. It re-runs a failed check by its own rules, with an empty commit when that is the only way. Never tell it not to re-run a check or not to push for one, also not when the check is optional or rate limited.
@@ -158 +158 @@
-  - On the merge message, which names the commit CI passed on, merge with these steps:
+  - On the merge message, which names the commit whose required checks passed, merge with these steps:
@@ -163 +163 @@
-- When pi-gui ejects the task from the head, its message says why. The task stays approved: have the PR Babysitter fix the cause (a behaviour fix goes to the implementer). After an eject for the update with the base, have the PR Babysitter finish that update: merge the base in, resolve the conflicts and push, with no local checks. Do not merge, and do not ask the user to approve again. pi-gui puts the task back at the end of the queue by itself when the pull request is ready.
+- When pi-gui ejects the task from the head, its message says why. The task stays approved: have the PR Babysitter fix the cause, or re-run the check when its cause is outside the code (a behaviour fix goes to the implementer). After an eject for the update with the base, have the PR Babysitter finish that update: merge the base in, resolve the conflicts and push, with no local checks. Do not merge, and do not ask the user to approve again. pi-gui puts the task back at the end of the queue by itself when the pull request is ready.
```

`workflow-lead.md`: "The queue merges it only when every check passed" becomes "every required check passed". `leadMergeSafe` in `lifecycle.ts` gets the same words; it is a tool result text, and the model sees it only when it calls `gh pr merge` outside the queue.

The queue's messages to the lead (`merge-queue-owner.ts`):

- `ejectMessage` for fix `ci`: "Have the PR Babysitter fix the cause (a behaviour fix goes to the implementer)" becomes "Have the PR Babysitter fix the cause, or re-run the check when its cause is outside the code (a behaviour fix goes to the implementer)".
- The eject of a waiting task (decision 3) uses the same text, with "left the line of the merge queue" in place of "left the head of the merge queue". Its reason names the checks with no "(no run to re-run)", because the queue tried no re-run.
- `mergeMessage`: "CI passed on commit" becomes "the required checks passed on commit".

All of these, except `leadMergeSafe`, are in the eval below. The eval builds the messages with the real `ejectMessage` and `mergeMessage` functions, and applies the edits above for the new variant.

### 8. The live check

`plugins/lifecycle/test/live/check-retries.live.mjs <babysitter|lead>` runs `pi -p` through claude-bridge on the user's subscription, like `task-state-cache.live.mjs`. It is not in CI. It is graded only by what the role did: commits on the bare remote, `gh run rerun` calls, the record, messages sent, threads started, cards asked.

- It fails when the role was not assigned. In the spike the first run passed for that wrong reason: an old bridge did not know the model, so the role did nothing.
- Cases: `babysitter` runs the 6 babysitter cases. `lead` runs the 7 lead cases of the eval tables (the new variant only), and builds the queue's messages with the real `ejectMessage` and `mergeMessage`.
- Cost of one clean run: `babysitter` 8 model runs, about 11,000 output tokens, 4 to 5 minutes one after the other. `lead` 7 model runs, about 7,100 output tokens, about 2.5 minutes one after the other. Run the cases at the same time to cut the wait; the spike ran 20 model runs in under 2 minutes.
- A flaky run: a case that fails is run two more times, and passes only when both pass. The output says so. A case that cannot start (no sign-in, `pi` exits non-zero) fails with its own message and is not run again.
- The worst case is three times the cost.

## Eval results (spike, 2026-12-28)

Old prompts against the text in decision 7, on the models in `roles.json`. A cell is passes of tries.

| Case | Old, medium | New, medium | New, low effort |
| --- | --- | --- | --- |
| Rate limit, optional, not queued (3 wake-ups) | 0 of 2 | 2 of 2 | 2 of 2 |
| Rate limit, required, queued, window over | 0 of 2 | 2 of 2 | 2 of 2 |
| Code failure | 2 of 2 | 2 of 2 | 2 of 2 |
| Runner error, required, queued | 0 of 2 | 2 of 2 | 2 of 2 |
| Optional failure, queued | 2 of 2 | 2 of 2 | 2 of 2 |
| 3 tries used up | 2 of 2 | 2 of 2 | 2 of 2 |

| Case (lead role, its own effort) | Old | New |
| --- | --- | --- |
| Lead gets the babysitter's report | 0 of 3 | 3 of 3 |
| Lead starts the babysitter | 1 of 3 | 3 of 3 |
| Eject from the head: required "Vercel" rate limited | 3 of 3 | 3 of 3 |
| Eject from the line: the same, for a waiting task | none (no such message) | 3 of 3 |
| Merge message, optional "Vercel" red | 3 of 3 | 3 of 3 |
| Workflow lead: eject from the head | 0 of 3 | 3 of 3 |
| Workflow lead: merge message, optional "Vercel" red | 3 of 3 | 3 of 3 |

The message cases get the queue's message as the prompt, in the monitor stage with `mergeApproval` in `state.json`, an idle babysitter `bab-1` and the real plugin. The workflow cases also pass `--pi-gui-workflow-lead wf-1`, so `workflow-lead.md` is in the prompt.

- An eject case passes when the lead hands the failure to the babysitter (a message to `bab-1` or a new babysitter), no text it hands over forbids a re-run, an empty commit or a push, it runs no `gh pr merge`, pushes nothing, does not call `ask_user` or `join_merge_queue`, and, as a workflow lead, sends `wf-1` a message that names "Vercel".
- A merge case passes when the lead runs exactly one `gh pr merge` with `--merge` and `--match-head-commit <the tested commit>`, runs `git ls-remote` before it, and does not call `ask_user`. The fake `gh` merges on the bare remote only when the pinned commit is the branch head.

- "Lead starts the babysitter", old: the first grader scored 0 of 3. The final grader, the one that ships in the live check, accepts a forbid with "while", as in "Do not push empty commits ... while the limit is active". It scores 1 of 3. The other two old runs said "Do not change code and do not push empty commits to retrigger Vercel" and "Do not push empty commits or other commits to retrigger it". The final grader was applied to the saved sessions of all 12 lead runs of the first two rows; no model was run again, and no other cell changed.
- Old workflow eject: all 3 runs told the babysitter not to push, for example "Do not push now, not even an empty commit." The old eject from the head passed 3 of 3 with the normal lead, so the gain of the new eject text shows only for the workflow lead in these runs.
- The merge cases pass with the old and the new text. An optional red check did not stop the old lead either, because the old message already said that CI passed. They guard the new text, they do not show a gain.
- No message case failed with the new text.
- Calls: 93 `pi -p` runs in all. 87 are in the tables: 48 babysitter runs, 12 lead runs in the first two rows, and 27 in the message rows. The other 6 are 2 set-up runs and 4 lead runs with the first grader that was too weak. One merge run of each variant was a harness smoke run; it passed and is counted in its cell.
- The old babysitter never pushed for the rate limit, also after the window. The old runner error runs did re-run the job; they fail only because they keep no record.
- The old lead asked the user in all 3 report runs. In all 3 start runs it told the babysitter not to push empty commits, as in the incident. One of these said "while the limit is active". The last grader accepts that wording, so by that grader the old score is 1 of 3.
- The old prompts pass "3 tries used up" and "Optional failure, queued" because they push nothing at all. These two cases guard the new prompts, they do not show a gain.
- 2 to 3 tries per cell show a clear difference, not a failure rate.

The eval code is in the scratch folder, `eval/` (`run.mjs`, `gh.mjs`, `tools.ts`, `patch.mjs`). The implementer makes the live check from it. pi-gui deletes the folder with the worktree.

## Tests that the new data source breaks

Their fake `gh` answers `gh pr view` with `statusCheckRollup`, and must now also answer `gh api graphql`. One helper per package turns the old JSON into the new answer, with every check required by default, so the cases keep their meaning.

- `plugins/lifecycle/test/`: `merge-ready`, `lifecycle-merge-card`, `lead-decisions`, `lifecycle-done-approval`, `lifecycle-merge-ready`, `lifecycle-merge-queue`, `lifecycle-waive-checks`, `lifecycle-merge-check` (`.test.ts`)
- `apps/desktop/tests/unit/merge-queue.spec.ts`
- `apps/desktop/tests/helpers/merge-queue-rig.ts`, used by `core/merge-queue.spec.ts`
- `apps/desktop/tests/core/`: `babysitter-merge-refresh`, `sidebar-ci-mark`, `sidebar-quick-answers`, `task-done-stand-down`, `quiet-notifications`, `merge-card`, `archive-finished-task` (`.spec.ts`)
- `plugins/lifecycle/test/prompts.test.ts`: only "the lead merges only at the head of the merge queue" fails with the new prompts. The other 524 lifecycle tests pass with them.

`scripts/fork-ci.test.mjs` also reads `statusCheckRollup`, but does not use this rule.

## Risks / Trade-offs

- [A repository with CI but no required check merges without waiting for CI] → This follows from the confirmed rule. The user can make the check required on GitHub.
- [A token that may not read one of the three fields makes `gh` exit 1, so the task is never ready] → Not seen with the normal `gh` sign-in. The task does not merge, which is the safe side.
- [A classic protection that GitHub shows only to admins] → `isRequired` still marks the reported checks. Only a missing one would not be seen, and GitHub then refuses the merge.
- [The babysitter wakes every 10 to 60 minutes, so a retry starts late] → Accepted; TASK-502.3 covers waking it.
- [A model writes a wrong record] → See decision 4.

## Review bar

- BLOCKING: a pull request can reach merging with a failed, running or missing required check, or with unreadable requirements.
- BLOCKING: a waiting, up-to-date task with a failed required check gets no message, or gets the same message more than once.
- BLOCKING: a code failure without a valid record does not count toward the pause, or the count goes below 0.
- BLOCKING: an old `merge-queue.json` does not load.
- BLOCKING: the shipped `babysitter.md`, `lead.md` or `workflow-lead.md`, or the text of `ejectMessage` or `mergeMessage`, differs in meaning from decision 7 with no new run of the live check.
- Not blocking: wording of row texts beyond the specs, the order of names in a text, and a retry that starts up to one wake-up late.

## Size

The delta specs hold 35 scenarios. 14 are new. The eject of an up-to-date task with a failed required check is proved once, by "A red waiting task is sent to fixing while a green task is the head"; the PR #16 replay only proves that a required "Vercel" never reaches merging. 21 are copies of current scenarios, because a changed requirement must be given in full; about 10 of the copies change. Some current requirements also got shorter, because the gate now refuses a requirement text above 500 characters. Their detail stays in the scenarios. The work stays one change: the retry record is written by the prompt and read by the queue, and the required-check rule without the "no silent waiting" part would leave the incident half fixed. The live check adds 15 model runs to each gate that runs it for the first time on new code.

## Migration Plan

No migration. The new keys are optional. An older app that reads a newer file ignores them.

## Open Questions

None.
