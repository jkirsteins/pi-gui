## MODIFIED Requirements

### Requirement: Every check passes when run again

The system SHALL run every scenario's "Verified by" command before a pull request is marked ready, and SHALL refuse when any command fails, naming the scenario and showing the output. A command SHALL NOT run again when the check ledger shows it passed on the same code: the worktree is clean, and HEAD's tree differs from the recorded tree only under `openspec/`.

#### Scenario: All checks pass

- **WHEN** everything is pushed and every check exits zero
- **THEN** the gate passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build passes when everything is pushed and every check passes"`

#### Scenario: A failing check blocks the gate

- **WHEN** one scenario's check exits non-zero
- **THEN** the gate fails, names that scenario and shows the check's output
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build fails on the scenario whose check fails and shows its output"`

#### Scenario: A shared check runs once

- **WHEN** two scenarios name the same command
- **THEN** the command is run once
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the same check command is run once even when several scenarios share it"`

#### Scenario: A check that passed on the same code is not run again

- **WHEN** in a clean worktree of a git repository whose branch is pushed and whose pull request is open, the pr gate passes for a change `x` with one scenario
- **AND** the pr gate runs again with nothing changed, then the review log is cleared, the pull request is marked ready, and the monitor gate runs
- **AND** the change folder is moved to `openspec/changes/archive/2026-01-01-x/` in a commit that changes nothing else, it is pushed, and the monitor gate runs again
- **THEN** the scenario's check ran exactly once, in the first pr gate, and every gate passed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "a check that passed on the same tree is not run again by the pr or monitor gate"`

## ADDED Requirements

### Requirement: Check runs are recorded on clean code

The system SHALL record every scenario check that a gate or `amend_contract` runs in a check ledger, `.pi/task/checks.json` in the worktree. Each entry SHALL hold the command, its exit code and the tree hash of HEAD (`git rev-parse HEAD^{tree}`). A run SHALL be recorded only when the worktree is clean and HEAD's tree is the same both before and after the run.

#### Scenario: Runs are recorded only on a clean worktree

- **WHEN** the checks `true` and `exit 3` run in a clean worktree
- **THEN** the ledger has one entry for each, with exit codes 0 and 3 and the tree hash of HEAD
- **AND** when an untracked file is then added and `true` runs again, `true` is run and the ledger is unchanged
- **AND** when the untracked file is removed and the check `touch late.txt` runs, it leaves no entry
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "check runs are recorded with their tree only when the worktree is clean"`
