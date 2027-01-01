## Context

The role instructions are the files in `plugins/lifecycle/prompts/`. Every role gets `always.md`. The lead gets `lead.md`, and `lead-backlog.md` only in a project with a backlog. `plugins/lifecycle/test/prompts.test.ts` pins many lines word for word.

The PR gate and the monitor gate run every scenario check. They already skip a check that passed on the same code, and they ignore files under `openspec/` for that. So a worker's extra runs add nothing.

## Goals / Non-Goals

**Goals:** the instructions stop asking for repeat runs, and they say what to do with a failing test outside the task's own work.

**Non-Goals:** no change to the gates, the scope check, the record of check runs, the merge queue or CI. Workers do not reuse a recorded run. That is TASK-431.6, which may have the implementer end its pass with `check_gate` stage `pr`. Nothing here forbids that. The line that forbids the lead's own `check_gate` with `pr` stays.

## Decisions

The texts below are final. Copy them word for word.

### 1. `always.md`, rule 5

Replace "After implementing, run the checks yourself and report what you ran and what happened." with:

> After implementing, run the checks your role's instructions name and report what you ran and what happened. Whatever your role's instructions say, run no tests and no scenario checks because of a change that touches only files under `openspec/`.

### 2. `always.md`, new rule 13, after rule 12

> 13. Run a failing test outside this task's own work at most twice in total on the same code. If the second run passes, the test is flaky. If it fails, the test is broken. If the test covers code this task changed, fix it in this task. Otherwise report it to the lead as flaky or broken, with its name and its error, and go on with your work. Never skip it in this task's pull request.

The rule stands once, in the shared rules, because the implementer, the reviewer and the babysitter can all meet such a test. It is a new last rule, so no other rule number changes.

### 3. `implementer.md`

Replace the start of the line "- After each scenario passes: run the repository's baseline checks if it has them, commit, and push." with "- After each scenario passes: commit and push." The rest of the line stays. Add this line after it:

> - Run the repository's whole-repo suites (its baseline checks), if it has them, once: after your last scenario passes and before you report to the lead. Run them again only if the code changed since that run.

### 4. `babysitter.md`, Rules

Replace the line that starts with "- After anything you push" with:

> - After you push a change to the code, except the merge queue's update and an empty commit, run the check commands in the `## Scenario checks` section of the change's `tasks.md` once, so a fix cannot break acceptance. After any other push, run no checks.

The words "except the merge queue's update and an empty commit" stay on purpose. The requirement "The babysitter recovers from a check that needs only a new run" quotes them. That requirement stays true as it is, so this change does not touch it. See decision 8.

### 5. `babysitter.md`, step 4

Add this item before the item that starts with "Find the cause in its logs":

> - A failed test outside this task's own work (rule 13): the failed CI run is its first run. When `gh run view <run id> --json attempt` prints 1 and you have not reported this test on the same code, start the second with `gh run rerun <run id> --failed`. Otherwise the second run is used: start no other. In the merge queue, do this only after the lead passes on the queue's message about the failure, because the queue re-runs the checks of its head itself. On your next wake-up, act on the result as rule 13 says.

Change the start of the next item from "Find the cause in its logs" to "For every other failure, find the cause in its logs". Indent the new item like its neighbours, with 3 spaces.

- **One counter for both re-runs.** The merge queue re-runs a failed run with the same command. GitHub counts both in the attempt number of the run. So the babysitter sees a re-run by the queue, and needs no record of its own.
- **Why wait for the queue's message.** When the babysitter and the queue both act on the head at the same time, the same commit can get three runs. The queue sends the message only when it is done with the check.
- **The optional check rule comes first.** The item above it leaves a failing optional check alone in the merge queue. It does not change.
- **The section "A check that needs only a new run" does not change.** It allows up to 3 new runs and is still never used for a failed test.
- **Known limit.** An earlier re-run for another reason, such as a lost runner, also raises the attempt number. Then a test that failed once is reported as broken. That costs one report and never an extra run.
- **Known limit: a push for another check.** An empty commit for another check starts all CI checks again, so a test that already ran twice on this code runs once more. The babysitter starts no further run for that test.
- **Known limit: a flaky test that passes on the queue's re-run.** The queue sends no message about it, so nobody reports the test and the merge goes on. It is reported when it next fails where a role sees it. A report needs a change to the queue's message.

### 6. `lead.md`

- In Review, delete the sentence "After code changes from review fixes, every check runs once more."
- In Build, add this sentence at the end of the line that starts with "- Do not call `check_gate`": "At every stage, never ask a worker to run scenario checks that a gate will run." It names scenario checks only, because the designer's own `check_gate` with `build` runs none.
- In Merge, in the line that starts with "- When pi-gui ejects the task from the head", add this sentence after "(a behaviour fix goes to the implementer).": "A broken test that covers no code this task changed (rule 13) is an out-of-scope finding: do not have it fixed in this task, also when the message asks for a fix." The queue's message still asks for a fix, because the merge queue does not change.
- The sentence "Do not ask for another run of the checks: the `set_stage` call runs them." in the archive line stays. A current scenario quotes it, and a live check was built for that line.

### 7. `lead-backlog.md`

Add this line after the line that starts with "- When you or a worker find an issue that is out of scope":

> - A flaky test that a worker reports is the exception: show no card. Search the backlog for a task for that test. If there is none, file one with `task_create` without asking the user. The task asks first for a separate change that skips the test with the test framework's standard skip or tag mechanism, with a skip reason that names the task, and then for the fix. Do not start it: it waits like any other backlog task.

A project with no backlog does not get this file. There the lead shows the usual out-of-scope card, which already covers a bug that a worker reports. A broken test also goes on the usual card in every project.

### 8. No live model check

The gate runs every scenario of a changed requirement, also the ones that did not change. Three requirements near this change hold a live check that spends the user's Claude subscription. This change makes none of them untrue, so it does not touch them.

`reviewer.md` and `designer.md` hold no line that conflicts, so they do not change.

## Spike results

All spikes ran in a clone in the scratch folder on 2026-12-31.

- **The texts.** With the final texts, the full lifecycle suite ran 524 tests: 520 passed and 4 failed. All 4 pin a replaced line, and tasks 1.2 and 1.4 name them.
- **The check commands.** Draft tests with the 7 new names were run through the commands in `tasks.md`. The 7 commands exit 1 with the old prompts and 0 with the new ones. A name that matches no test also gives exit 1. Without the `grep`, that case exits 0. The command for "No prompt mentions Plan or a task kind" passes with the old prompts, because that scenario only loses a clause.
- **The archive.** `openspec archive` applies the change: 3 requirements added, 1 modified.
- **The attempt number.** `gh run view 52876002732 -R rust-lang/cargo --json attempt,headSha` prints attempt 2, and attempt 1 of that run has the same commit. A run of this repository that nobody re-ran prints 1.

## Risks / Trade-offs

- A model can ignore an instruction. The tests cannot show that. Accepted, see the review bar.
- The prompts grow by about 1,650 characters in total. Rule 13 is the part that every role pays for.

## Review bar

The scenario checks prove that the instruction files hold the new texts and no longer hold the replaced ones. They leave out whether a model follows the texts, and how a real flaky test, a real CI re-run or a real merge queue goes. What they leave out is an accepted risk.
