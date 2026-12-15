# gate-runs Specification

## Purpose

TBD - created by archiving change gate-progress-and-cancel. Update Purpose after archive.

## Requirements

### Requirement: A gate run shows its progress

`set_stage` and `check_gate` SHALL report each gate step through the tool's update callback as the step starts. Before each distinct check command the update text SHALL be `Check N of M: <command>`, where M is the number of distinct check commands in the gate. Before the independent design check it SHALL be `Independent design check`. Before the independent scope check it SHALL be `Independent scope check`.

#### Scenario: The tool reports each gate step as it starts

- **WHEN** `set_stage` moves a task from design to build
- **AND** `check_gate` runs the gate into pr for a change whose two scenarios name two different check commands
- **AND** `set_stage` then moves the task from build to pr with everything pushed
- **THEN** the update texts of the `set_stage` build call are `Independent design check`
- **AND** the update texts of the `check_gate` call are `Check 1 of 2: <first command>` and `Check 2 of 2: <second command>`, in that order
- **AND** the update texts of the `set_stage` pr call are `Check 1 of 2: <first command>`, `Check 2 of 2: <second command>` and `Independent scope check`, in that order
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-gate-runs.test.ts "set_stage and check_gate report each gate step as it starts"`

### Requirement: Stop ends a gate run

When the call's signal aborts, `set_stage` and `check_gate` SHALL kill the running check command with its whole process group, run no further check, and return within a few seconds. They SHALL pass the signal to the independent design and scope checks. A stopped call SHALL NOT change the task state, and its reply SHALL say the run was stopped and, for `set_stage`, that the stage stays where it was.

#### Scenario: Stop during a check command or an independent check

- **WHEN** `check_gate` and then `set_stage` run the gate into pr for a change with two scenarios whose check commands each start a background child and then wait for 60 seconds, and the call's signal aborts while the first command runs
- **AND** `set_stage` moves a task from design to build while the model call of the independent design check never answers, and the call's signal aborts
- **AND** `set_stage` moves a task from build to pr, with everything pushed and every check passing, while the model call of the independent scope check never answers, and the call's signal aborts
- **THEN** each call returns within 5 seconds of the abort
- **AND** each reply says the run was stopped, and each `set_stage` reply says the stage stays where it was
- **AND** the task state is the same as before each call
- **AND** no process started by the check commands is still running
- **AND** the model calls of the design check and of the scope check each received an aborted signal
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-gate-runs.test.ts "stop ends a gate run, keeps the stage and leaves no process"`

### Requirement: A check command is killed with its whole process group

`nodeExec` SHALL start the command in a new process group. On timeout or abort it SHALL send SIGTERM to the group, and SIGKILL 2 seconds later if any process of the group still runs. It SHALL resolve with a non-zero code once the group is empty, or 1 second after the SIGKILL at the latest. The result SHALL say whether the command timed out or was stopped. A check command that timed out SHALL fail its scenario, and the failure SHALL say the command timed out.

#### Scenario: A timeout or a stop kills the whole process group of the command

- **WHEN** `nodeExec` runs a `bash -lc` command that starts a background child which ignores SIGTERM and holds stdout open, starts a second background child which ignores SIGTERM and has its input and output redirected to `/dev/null`, prints `started`, and waits for 60 seconds
- **AND** this runs once with a timeout of 500 ms, and once with no timeout and a signal that aborts after 500 ms
- **THEN** each call resolves within 5 seconds with a non-zero code, stdout `started`, and `killed` set to `timeout` and `abort` in turn
- **AND** no process started by the command is still running
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/exec.test.ts "a timeout or a stop kills the whole process group of the command"`

#### Scenario: A check killed by its timeout fails and says it timed out

- **WHEN** the gate into pr runs a scenario's check command and the command is killed by its timeout
- **THEN** the gate fails, names the scenario, and says the command timed out after 30 minutes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "a check killed by its timeout fails and says it timed out"`

### Requirement: The independent checks have a time limit and honour Stop

`runGateCheck` SHALL give the model call an abort signal that aborts when the caller's signal aborts or when the time limit passes. The time limit SHALL be 10 minutes. `runGateCheck` SHALL return when that signal aborts, even if the model call has not returned. A timeout SHALL give a failing verdict that says the check timed out. A stop SHALL give a failing verdict that says the check was stopped.

#### Scenario: An independent check that times out or is stopped fails

- **WHEN** `runGateCheck` runs with a model call that never answers, once with a time limit of 100 ms, and once with a long time limit and a signal that aborts after 100 ms
- **THEN** each call returns within 1 second with a verdict that does not pass
- **AND** the first verdict's reason says the check timed out and the second says it was stopped
- **AND** the signal the model call received is aborted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "an independent check that times out or is stopped fails"`
