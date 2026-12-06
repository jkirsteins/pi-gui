# task-stages Specification

## Purpose

Defines the stages every task passes through and how threads are named, so the current role and stage are visible in the sidebar and no stage can be skipped.

## Requirements

### Requirement: Stage order

The system SHALL move a task through the stages discuss, design, build, pr, review, monitor and done, forward one stage at a time, and SHALL allow going back to any earlier stage.

#### Scenario: Stages cannot be skipped

- **WHEN** a task in discuss is moved to build
- **THEN** the move is refused and the reply names design as the next stage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/stages.test.ts "a task moves forward one stage at a time"`

#### Scenario: Going back is allowed

- **WHEN** a task in build is moved to design
- **THEN** the move is accepted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/stages.test.ts "a task can always go back to an earlier stage"`

### Requirement: Thread names show role and stage

The system SHALL name a worker thread by its role and task, and the lead thread by the task's stage and name.

#### Scenario: Worker thread name

- **WHEN** a reviewer works on the task "bump pi"
- **THEN** its thread is named "Reviewer: bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "worker threads are named by role and task"`

#### Scenario: Lead thread name

- **WHEN** the task "bump pi" is in the design stage
- **THEN** the lead thread is named "[Design] bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the lead thread is named by stage and task"`

### Requirement: A merge-ready lead is named Ready

While a task is in the monitor stage and its pull request is ready to merge, the system SHALL name the lead thread "[Ready] <task>" instead of "[Monitor] <task>". In any other stage readiness SHALL NOT affect the name.

#### Scenario: Lead name in monitor, ready and not ready

- **WHEN** the task "bump pi" is in the monitor stage, first with a ready pull request, then with one that is not ready
- **THEN** the lead thread is named "[Ready] bump pi", then "[Monitor] bump pi"
- **AND** a task in the review stage is named "[Review] bump pi" whatever the readiness value
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a merge-ready lead is named Ready"`

### Requirement: Merge readiness rule

A pull request SHALL count as ready to merge when it is open, not a draft, its `mergeable` is `MERGEABLE`, and every reported check has finished as success, neutral or skipped. No reported checks counts as passed.

#### Scenario: What counts as ready to merge

- **WHEN** the readiness rule is given pull request JSON from `gh pr view --json state,isDraft,mergeable,statusCheckRollup`
- **THEN** it is ready for: open, not draft, mergeable, no checks; and open, not draft, mergeable, with one successful, one neutral and one skipped check
- **AND** it is not ready for each of: a draft; state CLOSED; state MERGED; mergeable CONFLICTING; mergeable UNKNOWN; one failing check; one check still in progress; one commit status in state PENDING; JSON that does not parse
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "pull request readiness"`

### Requirement: Merge readiness is re-checked in monitor

The system SHALL re-check readiness with `gh pr view` each time a lead turn settles in the monitor stage, SHALL treat a failed command as not ready, and SHALL NOT run the check in any other stage.

#### Scenario: Readiness is refreshed only in monitor

- **WHEN** the refresh is run with a fake command runner, once in the monitor stage with a ready pull request, once in the monitor stage with `gh` exiting non-zero, and once in the review stage
- **THEN** the first stores ready in the task state and returns the name "[Ready] <task>"; the second stores not ready and returns "[Monitor] <task>"; the third never calls `gh` and returns "[Review] <task>"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "merge readiness is refreshed only in monitor"`

#### Scenario: The extension renames the lead when its turn settles

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the monitor stage with task name "ship it", the session holds the lead role, and a fake `gh` script placed first on `PATH` prints a ready pull request; then `session_start` and `agent_settled` are fired; then the fake `gh` is switched to print a draft pull request and `agent_settled` is fired again
- **THEN** after the first `agent_settled` the session name is "[Ready] ship it"
- **AND** after the second it is "[Monitor] ship it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-ready.test.ts "a lead turn settling in monitor renames the lead by readiness"`
