# build-gate Specification

## Purpose

Defines what must hold before a pull request is marked ready: every scenario's check passes when run again and no work is left only on the local machine.

## Requirements

### Requirement: Every check passes when run again

The system SHALL re-run every scenario's "Verified by" command before a pull request is marked ready, and SHALL refuse when any command fails, naming the scenario and showing the output.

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

### Requirement: Nothing is left unpushed

The system SHALL refuse to leave the build stage while the worktree has uncommitted changes, the branch has never been pushed, commits are missing from the remote, or no pull request exists for the branch.

#### Scenario: Uncommitted changes

- **WHEN** the worktree has a modified file
- **THEN** the pushed check fails and says there are uncommitted changes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "uncommitted work fails the pushed check"`

#### Scenario: Branch never pushed

- **WHEN** the branch has no upstream
- **THEN** the pushed check fails and says the branch has never been pushed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "a branch that was never pushed fails the pushed check"`

#### Scenario: Commits not on the remote

- **WHEN** two commits are ahead of the remote branch
- **THEN** the pushed check fails and names the count
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "commits that are not on the remote fail the pushed check"`

#### Scenario: No pull request

- **WHEN** no pull request exists for the branch
- **THEN** the pushed check fails and says so
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "a branch without a pull request fails the pushed check"`
