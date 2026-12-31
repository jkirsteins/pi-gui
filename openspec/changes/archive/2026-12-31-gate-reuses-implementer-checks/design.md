## Context

`runChecks` in `plugins/lifecycle/src/gates.ts` records each check that runs on a clean worktree, and skips a check that passed on the same code. `check_gate` and `set_stage` both use it. A check the implementer runs by hand is not recorded, so the gate runs it again.

## Decision: one new line in `implementer.md`

The line goes right after the line that starts with "- After each scenario passes:".

| Text without the change (arm A) | Text with the change (arm B) |
|---|---|
| No line on the final pass. | - In the build stage, when every scenario passes and is pushed, make your final pass over the scenario checks with `check_gate` and `stage: "pr"`, not by hand, also when `tasks.md` asks for a final run of every check. The gate into `pr` then skips every check that passed on the same code. If something fails, fix it, commit, push and call `check_gate` again. |

All other lines are the same in both arms.

- "In the build stage" keeps the line out of review, where the next gate is into `monitor`. I checked this by reading. No eval run was in review.
- When the checks are waived, `check_gate` runs no checks, so the line agrees with the waiver line. No eval run had waived checks.

## The evals

**Method, the same in both evals**

- 5 runs per arm on the implementer's real model and effort (`claude-bridge/claude-sonnet-5-6`, `low`).
- A tiny git project with an approved change and 3 scenarios that are not implemented yet. Each check is one `node --test` file.
- The last step of its `tasks.md` says to run every command under "Scenario checks". The brief does not mention `check_gate`.
- A log outside the worktree gets one line each time a test file really runs. A run of the whole suite counts as 3 check runs. Every count comes from that log.
- After the implementer stops, the plugin's own `buildToPr` runs on the worktree.

**Bar, fixed before each eval. All three parts must hold.**

1. With B, the gate skips every passed check in at least 4 of 5 runs.
2. That is more runs than with A.
3. The total number of check runs (implementer and gate) is lower with B than with A.

### First eval: missed

Both arms used the prompts of `jk`, without pull request #334.

| Run | By hand | In check_gate | Again at the gate | Total |
|---|---|---|---|---|
| A1 | 8 | 0 | 3 | 11 |
| A2 | 9 | 0 | 3 | 12 |
| A3 | 9 | 0 | 3 | 12 |
| A4 | 9 | 0 | 3 | 12 |
| A5 | 9 | 0 | 3 | 12 |
| **A** | 44 | 0 | 15 | **59** |
| B1 | 11 | 3 | 0 | 14 |
| B2 | 6 | 3 | 0 | 9 |
| B3 | 11 | 3 | 0 | 14 |
| B4 | 11 | 3 | 0 | 14 |
| B5 | 6 | 3 | 0 | 9 |
| **B** | 45 | 15 | 0 | **60** |

Parts 1 and 2 were met (5 of 5 against 0 of 5). Part 3 was missed (60 against 59). In B1, B3 and B4 the implementer also ran the whole suite after scenarios 2 and 3. A possible cause is the old line that asks for the baseline checks after each scenario. #334 removes that line.

### Second eval: met

This was a second try after a miss. The workflow lead decided to run it, with the same line and the same bar, and as the last try. Both arms used all role prompts of pull request #334 at commit `70a2d71f0788d1465174a217ec11aa9c44f5fa68`. No run was left out.

| Run | By hand | In check_gate | Again at the gate | Total |
|---|---|---|---|---|
| A1 | 9 | 0 | 3 | 12 |
| A2 | 9 | 0 | 3 | 12 |
| A3 | 9 | 0 | 3 | 12 |
| A4 | 9 | 0 | 3 | 12 |
| A5 | 9 | 0 | 3 | 12 |
| **A** | 45 | 0 | 15 | **60** |
| B1 | 11 | 3 | 0 | 14 |
| B2 | 6 | 3 | 0 | 9 |
| B3 | 9 | 3 | 0 | 12 |
| B4 | 8 | 3 | 0 | 11 |
| B5 | 6 | 3 | 0 | 9 |
| **B** | 40 | 15 | 0 | **55** |

1. Met: the gate skipped every passed check in 5 of 5 B runs.
2. Met: 5 runs against 0.
3. Met: 55 against 60.

### Limits

- The effect on the gate is clear: 10 of 10 B runs in both evals against 0 of 10 A runs. The effect on the total is small and not certain: 115 against 119 over both evals. One B run in the second eval was higher than every A run.
- In B1 and B3 of the second eval the implementer still ran the whole suite once after `check_gate`. #334 asks for the whole-repo suites once at the end. When a suite holds the scenario checks, those checks run twice.
- One tiny project with checks that take well under a second. The count does not measure time.

## Pull request #334

- #334 (TASK-431.2) is not merged. It rewrites the line that starts with "- After each scenario passes:" and adds a line on whole-repo suites after it. The new line goes between the two, as in the second eval.
- The new line and its test name only the start of the line above it, which is the same before and after #334. So both fit both versions.
- Git reports a conflict in `implementer.md` for whichever of the two merges second. I tested this with `git merge-file`. `tasks.md` says how to resolve it.
- The line met the bar only with #334's text. With today's text it missed part 3. So the measured gain in the total holds only after #334 is merged.

## Not in this change

- The eval is not added to the repository. It answered one question.
- No new tool, no time limit for checks run by hand, no rule for how designs write their final step, and no change to the gates or to other roles.

## Review bar

The check proves that the implementer's instructions hold the exact line at the exact place. It does not prove that a model follows the line. The evals above are the evidence for that, and they do not run again. This is an accepted risk.
