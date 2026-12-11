## ADDED Requirements

### Requirement: The monitor stage is labelled Merge

The system SHALL show the stage with the id `monitor` to the user as "Merge": in the lead thread title, in the "Stage: <label>" banner and in the lifecycle message. The stage id SHALL stay `monitor` in the stage list, in the task state and in the `set_stage` tool. No stage with the id `merge` SHALL exist.

#### Scenario: Merge label with the id monitor

- **WHEN** the stage list, the stage check and the stage label are read
- **THEN** the stage list is exactly discuss, design, build, pr, review, monitor, done
- **AND** `isStage("monitor")` is true and `isStage("merge")` is false
- **AND** `stageLabel("monitor")` is "Merge"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/stages.test.ts "the monitor stage is labelled Merge and keeps its id"`

## MODIFIED Requirements

### Requirement: A merge-ready lead is named Ready

While a task is in the monitor stage and its pull request is ready to merge, the system SHALL name the lead thread "[Ready] <task>" instead of "[Merge] <task>". In any other stage readiness SHALL NOT affect the name.

#### Scenario: Lead name in monitor, ready and not ready

- **WHEN** the task "bump pi" is in the monitor stage, first with a ready pull request, then with one that is not ready
- **THEN** the lead thread is named "[Ready] bump pi", then "[Merge] bump pi"
- **AND** a task in the review stage is named "[Review] bump pi" whatever the readiness value
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a merge-ready lead is named Ready"`

### Requirement: Merge readiness is re-checked in monitor

The system SHALL re-check readiness with `gh pr view` each time a lead turn settles in the monitor stage, SHALL treat a failed command as not ready, and SHALL NOT run the check in any other stage.

#### Scenario: Readiness is refreshed only in monitor

- **WHEN** the refresh is run with a fake command runner, once in the monitor stage with a ready pull request, once in the monitor stage with `gh` exiting non-zero, and once in the review stage
- **THEN** the first stores ready in the task state and returns the name "[Ready] <task>"; the second stores not ready and returns "[Merge] <task>"; the third never calls `gh` and returns "[Review] <task>"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "merge readiness is refreshed only in monitor"`

#### Scenario: The extension renames the lead when its turn settles

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the monitor stage with task name "ship it", the session holds the lead role, and a fake `gh` script placed first on `PATH` prints a ready pull request; then `session_start` and `agent_settled` are fired; then the fake `gh` is switched to print a draft pull request and `agent_settled` is fired again
- **THEN** after the first `agent_settled` the session name is "[Ready] ship it"
- **AND** after the second it is "[Merge] ship it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-ready.test.ts "a lead turn settling in monitor renames the lead by readiness"`
