## ADDED Requirements

### Requirement: Roles do not repeat check runs

The instructions SHALL NOT ask a role for a check run that proves nothing new. A change that touches only files under `openspec/` SHALL cause no run. The lead SHALL NOT ask a worker for scenario checks that a gate will run. The implementer SHALL run whole-repo suites once before it reports, and again only after a code change. The PR Babysitter SHALL run the scenario checks once after a code fix it pushes, and after no other push.

#### Scenario: A spec-only change causes no check run

- **WHEN** the rules that every role gets (`plugins/lifecycle/prompts/always.md`) are read
- **THEN** the rule on verifying says to run the checks that the role's instructions name after implementing, and, whatever those instructions say, to run no tests and no scenario checks because of a change that touches only files under `openspec/`

#### Scenario: The lead leaves the gate's checks to the gate

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** they say that the lead never, at any stage, asks a worker to run scenario checks that a gate will run
- **AND** they do not say that every check runs once more after review fixes

#### Scenario: The implementer runs whole-repo suites once

- **WHEN** the implementer's instructions (`plugins/lifecycle/prompts/implementer.md`) are read
- **THEN** the step after each scenario is to commit and push, with no run of the baseline checks
- **AND** whole-repo suites run once, after the last scenario passes and before the report to the lead, and again only if the code changed since that run

#### Scenario: The babysitter runs the scenario checks only after its code fix

- **WHEN** the PR Babysitter's instructions (`plugins/lifecycle/prompts/babysitter.md`) are read
- **THEN** they say to run the scenario checks once after a push that changes code, except the merge queue's update and an empty commit, and to run no checks after any other push

### Requirement: A failing test outside the task's own work runs at most twice

The instructions SHALL limit a failing test outside the task's own work to two runs in total on the same code, and a CI re-run by the babysitter or the merge queue counts as the second. A pass on the second run means flaky, a second failure means broken. A test that covers code the task changed SHALL be fixed in the task. Any other SHALL be reported to the lead and never fixed or skipped in the task's pull request, also when it fails in CI.

#### Scenario: Two runs tell flaky from broken

- **WHEN** the rules that every role gets are read
- **THEN** one rule says to run such a test at most twice in total on the same code, that a pass on the second run means flaky, and that a second failure means broken
- **AND** the same rule says to fix the test in this task when it covers code this task changed, and otherwise to report it to the lead as flaky or broken, to go on with the work, and never to skip it in this task's pull request

#### Scenario: The babysitter re-runs a failed CI job once

- **WHEN** the CI step of the PR Babysitter's instructions is read
- **THEN** it says to re-run the failed jobs for a failed test outside the task's own work only when the CI run is at its first attempt and the babysitter has not reported that test on the same code, and otherwise to start no other run
- **AND** it says that in the merge queue the babysitter does this only after the lead passes on the queue's message about the failure
- **AND** the step still leaves a failing optional check alone while the task is in the merge queue

#### Scenario: The lead has no unrelated broken test fixed in the task

- **WHEN** the lead's instructions on a task that the merge queue ejects are read
- **THEN** they say that a broken test that covers no code this task changed is an out-of-scope finding, and that the lead does not have it fixed in this task, also when the queue's message asks for a fix

### Requirement: A flaky test gets a backlog task without a card

In a project with a backlog, the lead's instructions SHALL make a reported flaky test the one exception to the out-of-scope card. The lead SHALL use the backlog task that exists for the test, or file one without asking the user. That task SHALL ask first for a separate change that skips the test, and then for the fix. The lead SHALL NOT start it.

#### Scenario: The lead finds or files the task for a flaky test

- **WHEN** the lead's backlog instructions (`plugins/lifecycle/prompts/lead-backlog.md`) are read
- **THEN** the line after the one on out-of-scope findings says that a flaky test is the exception and gets no card, to search the backlog for a task for that test, and to file one without asking the user when there is none
- **AND** the same line says that the task asks first for a separate change that skips the test with the test framework's standard skip or tag mechanism and a skip reason that names the task, then for the fix, and that the lead does not start it

## MODIFIED Requirements

### Requirement: The instructions know one kind of task

The lifecycle's instructions SHALL describe one kind of task: its contract is an OpenSpec change whose scenarios are the acceptance criteria. No prompt file SHALL mention a Plan task, a Spec task, a plan file, a task kind or `switch_task_kind`. `backlog.md`, which every thread with a backlog gets, SHALL hold no lifecycle step. `passive.md` SHALL NOT exist.

#### Scenario: No prompt mentions Plan or a task kind

- **WHEN** every file in `plugins/lifecycle/prompts/` is read
- **THEN** no file contains "Plan task", "Spec task", "Spec and Plan", "plan file", "plan approval card", "Task kind", "Kind:", "its kind" or "switch_task_kind", and the folder has no `passive.md`
- **AND** rule 1 of `always.md` contains "OpenSpec change", "`openspec/changes/<name>/`" and "acceptance criteria", and rule 4 still says "The designer edits only files under `openspec/`"
- **AND** `backlog.md` contains none of `set_stage`, `backlog_task` and "OpenSpec change", and `lead-backlog.md` has a line that contains "change name"
