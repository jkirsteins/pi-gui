# task-progress Specification

## Purpose

TBD - created by archiving change task-progress-facts. Update Purpose after archive.

## Requirements

### Requirement: The lifecycle records when a stage started, each gate try and each check run

The task state SHALL hold `stageEnteredAt`, the time the current stage started, and `gateTries`, the times of the gate tries in that stage. Creating the state or changing its stage SHALL set `stageEnteredAt` to now and drop `gateTries`. Each forward `set_stage` call that runs its gate step to the end SHALL add one gate try, pass or fail. `check_gate` SHALL add none. Each check run in the ledger SHALL carry `at`, the time it ended. Old states and ledgers without these fields SHALL still be read.

#### Scenario: Gate tries are counted in the stage and reset when the stage changes

- **WHEN** a lead thread starts a new task
- **AND** the task is moved to build, and `set_stage` to pr fails twice because the branch is not pushed
- **AND** `check_gate` into pr runs once
- **AND** the branch is pushed and `set_stage` to pr passes
- **THEN** the new task's state has a `stageEnteredAt` within 5 seconds of the start
- **AND** after the two failed calls the state has exactly 2 entries in `gateTries` and the same `stageEnteredAt` as after entering build
- **AND** after the passing call the stage is pr, `gateTries` is absent, and `stageEnteredAt` is not earlier than the start of that call
- **AND** every ledger run the passing call recorded has an `at` not earlier than the start of that call
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-progress.test.ts "gate tries are counted in the stage and reset when the stage changes"`

### Requirement: The progress line states the task's facts

`progressLine` SHALL build one line of parts joined with ` | `, leaving out a part whose fact is unknown: `Stage: <label> <time in stage>`; the scenarios part (Spec tasks in build or later only); `Last commit <age> ago`; `Gate tries <n>`; `Quiet <age>`, the time since the newest of stage start, gate try, ledger run and last commit; and the repeat-failure part. A duration SHALL read `<m>m` under an hour, `<h>h <mm>m` under a day, else `<d>d <h>h`. Quiet time SHALL carry no warning words.

#### Scenario: The progress line shows time in stage, scenarios, last commit, gate tries and quiet time

- **WHEN** a Spec task has been in build for 2 hours 5 minutes, has gate tries 50 and 30 minutes ago, and its last commit is 40 minutes old
- **AND** its change has 4 scenarios with 4 different check commands, and the ledger has runs on the current code for 3 of them: 2 passes and 1 failure, the newest 12 minutes ago
- **AND** the same task is also shown in stage design
- **THEN** the build line is exactly `Stage: Build 2h 05m | Scenarios 2/4 pass, 1 not checked (12m ago) | Last commit 40m ago | Gate tries 2 | Quiet 12m`
- **AND** the design line has no part starting with `Scenarios`
- **AND** durations of 59 seconds, 61 minutes and 26 hours read `0m`, `1h 01m` and `1d 2h`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/progress.test.ts "the progress line shows time in stage, scenarios, last commit, gate tries and quiet time"`

#### Scenario: A task without recorded times shows what is known

- **WHEN** a Spec task in build has a state without `stageEnteredAt` and `gateTries`, and a ledger whose runs on the current code have no `at`
- **THEN** the line starts with `Stage: Build | ` and its scenarios part ends with `(age not known)`
- **AND** the line has `Gate tries 0`, and its quiet time equals the age of the last commit
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/progress.test.ts "a task without recorded times shows what is known"`

### Requirement: Scenarios count only runs on the current code

The current code SHALL be the tree of `HEAD`, also with uncommitted changes. A ledger run SHALL count when its tree is that tree or differs from it only under `openspec/`. The newest counting run of a scenario's command SHALL decide pass or fail. The part SHALL read `Scenarios <passing>/<total> pass`, then `, <n> not checked` when some scenarios have no counting run, then `(<age> ago)` or `(age not known)`. With no counting run at all it SHALL read `Scenarios not known yet`.

#### Scenario: Runs on other code do not count

- **WHEN** a Spec task in build has a ledger whose only passing run for each scenario's command is on an older tree that differs from `HEAD` outside `openspec/`
- **THEN** its scenarios part is `Scenarios not known yet`
- **AND** after a passing run is recorded for one command on a tree that differs from `HEAD` only under `openspec/`, and the worktree gets an uncommitted change, the scenarios part starts with `Scenarios 1/`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/progress.test.ts "runs on other code do not count"`

### Requirement: A check that keeps failing on new code is named

When the runs of a scenario check command since its last pass (or all its runs, if it never passed) are failures on 3 or more different trees, the line SHALL end with `Failed on <n> code versions, no pass since: <scenario name>`, naming the first scenario that uses the command. When several commands qualify, it SHALL name the first in scenario order and add ` (+<k> more)`. Commands no current scenario uses SHALL be ignored.

#### Scenario: A check that failed on three code versions is named, one that passed since is not

- **WHEN** check A failed on trees t1, t2 and t3 in that order
- **AND** check B failed on t1 and t2, passed on t3, and failed on t4 and t5
- **AND** check C failed on t1 and t2 only
- **THEN** the line ends with `Failed on 3 code versions, no pass since: <scenario of A>`
- **AND** when check A then passes on t4, the line has no part starting with `Failed on`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/progress.test.ts "a check that failed on three code versions is named, one that passed since is not"`

### Requirement: The thread's status line shows the progress line and refreshes it

A thread of an active lifecycle task SHALL show the progress line in its status line in place of `Stage: <label>`, with the usage warning still first. The line SHALL refresh every 60 seconds while the session is open and after each `set_stage` and `check_gate` call, with one timer per session that stops on `session_shutdown`. A refresh SHALL NOT replace a lifecycle off or setup failed status. The line SHALL NOT appear in any prompt or in the "Task state" message.

#### Scenario: The status line refreshes each minute and after a gate, and stops at shutdown

- **WHEN** a lead thread of a task in build shows its status line
- **AND** a commit is made, and the timer ticks one minute
- **AND** `check_gate` into pr runs
- **AND** `set_stage` to pr runs and fails because the branch is not pushed
- **AND** `session_shutdown` runs, a new commit is made, and the timer ticks two more minutes
- **THEN** the first status starts with `Stage: Build`
- **AND** after the tick the latest status has `Last commit 0m ago`
- **AND** after `check_gate` the latest status has a scenarios part that is not `Scenarios not known yet`
- **AND** after the failed `set_stage`, with no timer tick in between, the latest status has `Gate tries 1`
- **AND** after `session_shutdown` and the two ticks no new status is set
- **AND** with the usage warning set, the latest status starts with the warning followed by ` | Stage: Build`
- **AND** no system prompt and no "Task state" message contains `Gate tries`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-progress.test.ts "the status line refreshes each minute and after a gate, and stops at shutdown"`

#### Scenario: Showing progress runs no check, calls no model and sends no message

- **WHEN** a task in build has a scenario whose check command creates a marker file
- **AND** the thread's status line refreshes 5 times on the timer
- **THEN** the marker file does not exist
- **AND** the fake model registry got no call, and the thread sent no message
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-progress.test.ts "showing progress runs no check, calls no model and sends no message"`

### Requirement: Short progress forms come from the same facts as the progress line

`progressShort(state, facts, now, withStage)` SHALL join with ` - `, leaving out unknown parts: the time in stage (after the stage label when `withStage`); in a Spec task in build or later, `<passing>/<total> pass` or `not checked yet`; `commit <age> ago`; and `quiet <age>`. It SHALL leave out gate tries and the loop text. `loopText(facts)` SHALL return the full line's repeat-failure part, or nothing. The full line SHALL not change.

#### Scenario: The short forms and the loop text agree with the full line

- **WHEN** the facts give the full line `Stage: Build 2h 05m | Scenarios 2/4 pass, 1 not checked (12m ago) | Last commit 40m ago | Gate tries 2 | Quiet 12m`
- **THEN** the short form without the stage is exactly `2h 05m - 2/4 pass - commit 40m ago - quiet 12m`, and with the stage exactly `Build 2h 05m - 2/4 pass - commit 40m ago - quiet 12m`, and `loopText` gives nothing
- **AND** with no counting run, the scenarios part of the short form is `not checked yet`
- **AND** for the same task in design entered 3 minutes ago, the short form with the stage is exactly `Design 3m - commit 40m ago - quiet 3m`
- **AND** without `stageEnteredAt`, the short form with the stage starts with `Build - ` and the one without starts with `2/4 pass - `
- **AND** with two checks that each failed on 3 code versions, `loopText` is exactly the full line's last part, which starts with `Failed on 3 code versions, no pass since: ` and ends with ` (+1 more)`, and neither short form contains `Failed`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/progress.test.ts "the short forms and the loop text agree with the full line"`
