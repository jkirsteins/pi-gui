## Context

`runLane` in `merge-queue-owner.ts` picks the head. A fixing task comes back only when `green === true`, at the back of its lane. An eject drops the tested commit, so the queue cannot tell a new commit from the failed one.

CI on a pull request cancels the older run when a new commit arrives (`fork-ci.yml`, `cancel-in-progress`).

## Goals / Non-Goals

**Goals:** use a free head at once for a fix; never delay a task that is ready at that time; keep every safety limit.

**Non-Goals:** batches or speculative merges; the "Checks running" text on a conflicting task (TASK-581); skipping CI for backlog-only base moves (TASK-547).

## Decisions

### 1. The rule

Head order in a lane that is not paused: the active head, the first green waiting task, the first fixed task, the first waiting task that lacks the base tip (`firstBehind`). Plain code decides; no model does.

- New optional field `failedHead` on `MergeQueueEntryRecord`. `eject` sets it to `entry.testedHead ?? info?.head`. `sendStuckToFixing` sets it to `info.head`. The store checks it with `optionalText`. The file version stays 1.
- New function `hasPushedFix(entry, info)` tests what the spec calls fixed.
- `stepHead` handles `fixing` like `waiting`: to checks when the commit holds the base tip, else to updating.
- `toChecks` and `toUpdating` clear `fix`, `failedHead`, `ejectCounted` and `retrying`. The rejoin at the back and the move to another base also drop `failedHead`.

### 2. Open points

| Point | Decision and reason |
| --- | --- |
| The new commit holds the base tip | It goes to checks. The running CI run counts, so nothing restarts. |
| Fixed task or red waiting task behind its base | The fixed task first. Its new commit has not failed; the other has. |
| Several fixed tasks | Lane order. An eject keeps a task's place in the list, so this is the join order. |
| Fix kind `merge` | Same rule as `ci`. Without a new commit it is green and rejoins at the back, as today. |
| Fix kind `update` | It must also be MERGEABLE. So a branch with conflicts cannot loop back to the head. |
| A check that waits for a retry | The babysitter's empty commit is a new commit, so it takes a free head. `gh run rerun` keeps the commit, so the task rejoins when green, as today. The babysitter starts at most 3 new runs. |
| A waiting task whose checks still run | It is not ready. The confirmed rule lets only ready tasks go first. |
| A push that is not a fix | The queue cannot tell. It costs one turn at the head. Each commit gives at most one turn, and 3 ejects pause the lane. |
| A new commit whose checks already failed | It is not fixed. It stays out of the head. |
| A paused lane | It picks no head. After "Resume" the fixed task can take it. |

If `gh` cannot read the pull request at the moment of an update eject, no failed commit is known. The task then follows the old rule.

### 3. The baseline of the comparison test

A task without `failedHead` follows the old rule. That is also how a file from an older version behaves. So the test needs no product setting: for the old rule, its fake host removes `failedHead` when it loads the file, and the test creates a new owner after each eject.

The spike proved this baseline. It played 6 scenes through the real old owner from `origin/jk` and through this baseline. The event logs were equal in all 6.

### 4. The texts

A fix can now go straight to the head, so a partial fix costs more. The texts only save time. They are not a safety measure: nothing merges before CI passes on a commit with the latest base.

End of the eject message for `ci` and `merge`, after "...puts it back at the end of the queue by itself.":

> When no other task is ready, it goes back to the head as soon as a new commit is pushed. So have one worker push the complete fix for every failed check in one push: a partial fix goes to the head, fails there and holds up the queue.

End of the eject message for `update`, after the same words:

> When no other task is ready, it goes back to the head as soon as a commit without conflicts is pushed.

`lead.md`, Merge section, after "pi-gui puts the task back at the end of the queue by itself when the pull request is ready.":

> When no other task is ready, it puts the task back at the head as soon as a new commit is pushed. So have one worker make the complete fix for every failed check and push it in one push.

`babysitter.md`, step 4, a new item after the one that ends "because a push starts the queue's checks again.":

> In the merge queue, never push a partial fix: a new commit can put the task back at the head at once, where the failures that are left hold up the queue. Find the cause of every failing required check first. When all of them are yours to fix, push all the fixes in one push. When one is not, for example a behaviour fix, push nothing and report every cause to the lead, which picks one worker for the complete fix.

The implementer's prompt does not change. The lead's message tells it what to push.

## Spike results

### The queue

The rule was built in a copy of `origin/jk` at a2d71077a. All 38 existing queue tests pass. So do 9 quick tests of the cases in decision 2.

Comparison, in simulated time. Each scene has an 11 minute CI run unless the timeline says otherwise. Merge times count from the start of the scene. CI minutes stop when a push cancels a run.

| Scene | Task | Merged, old -> new | CI minutes, old -> new | CI runs, old -> new |
| --- | --- | --- | --- | --- |
| Quiet, base moved | fixed task | 44 -> 33 | 22 -> 12 | 2 -> 2 |
| Quiet, base not moved | fixed task | 32.5 -> 32 | 11 -> 11 | 1 -> 1 |
| Busy, 4 ready tasks | all | no change | no change | no change |
| 2027-01-01 | PR #327 | 75.5 -> 65.5 | 24.5 -> 15.5 | 2 -> 2 |
| A task gets ready 1 minute after the fix | fixed task | 47 -> 33 | 22 -> 12 | 2 -> 2 |
| | the other task | 34 -> 46 | no change | no change |
| The same, and the first fix fails | fixed task | 69 -> 58 | 33 -> 24 | 3 -> 4 |
| | the other task | 34 -> 45 | no change | no change |

What this means:

- The gain is about one CI run of waiting time when the base moved. With an unmoved base there is almost none.
- The number of CI runs does not go down. The wasted run is cut short instead.
- **The cost:** a task that gets ready just after a fix took the head waits about one CI run longer. If that fix fails, the wait brought nothing. This follows from the confirmed rule, which looks only at tasks that are ready now.

### The texts

Real models from `roles.json`, old and new text on the same situations.

| Situation | Old text | New text |
| --- | --- | --- |
| Babysitter, two failures, one may be a behaviour fix: no partial push | 3 of 9 | 6 of 6 |
| Lead, a second failure comes while the first is being fixed: one push | 0 of 4 | 4 of 4 |
| Lead, two failures in the eject message: one push | 3 of 3 | 3 of 3 |
| Lead, the babysitter asks how to split two failures: one push | 3 of 3 | 3 of 3 |

- In the last two situations the old text does as well. They show no gain.
- The last row ran with an earlier wording of the new text and not with the final one. The third row passed 3 of 3 with both wordings; the table shows the final one.
- No run merged or asked for a second approval, with either text.
- The first version of the babysitter grader counted pushes and missed partial fixes. It now looks at the pushed code. The first 3 old runs were graded again by reading their reports.
- A first version of the late failure scene named a file that was not in the test repository. Its runs are not counted.
- A scene with one failure was dropped. The old text never said "one push" there (0 of 3), but one cause cannot be fixed in part, so the scene proves nothing.

## Review bar

- The queue tests prove logic and saved state with a fake `gh` and a fake clock. They do not prove GitHub's own timing or a real CI run.
- The comparison of the old and the new rule is a task (2.3), not a scenario: it proves this change once and is not a lasting product rule. Its test is still mandatory and stays in the unit tests. It is a simulation with fixed CI times. It proves order and direction, not the exact minutes of a real day.
- The live check proves what the models do in two hard situations and one plain one. A model can still answer differently in another situation. That is an accepted risk.
- The app's screens do not change and are not checked.

## Cost of the live check

One run has 9 cases and takes about 2 minutes. The 51 cases of the spike used on average 2,000 output tokens, 20,000 cache write tokens and 130,000 cache read tokens each. So one run uses about 18,000 output, 180,000 cache write and 1.2 million cache read tokens of the user's Claude subscription. The price in money was not reported.

## Risks / Trade-offs

- A task that gets ready just after a fix waits longer. See the cost above.
- The babysitter's step 2 pushes uncommitted work it finds in the shared worktree. It could push another worker's half-done fix. This risk exists today and was not tested. It now costs one turn at the head.

## Size

The change has 21 scenarios. 5 of them exist today and are only repeated, because one sentence of their requirement changes. The 16 new ones are short, one case each. They cover one rule and the texts that follow from it. The texts without the rule would be wrong, and the rule without the texts would make partial fixes cost more. So it stays one change.
