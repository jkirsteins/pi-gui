# build-gate Specification

## Purpose

Defines what must hold before a pull request is marked ready: every scenario's check passes when run again and no work is left only on the local machine.

## Requirements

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

### Requirement: The build gate needs something to check

The system SHALL refuse to leave the build stage when the task's change folder does not exist or has no scenarios.

#### Scenario: Missing or empty change

- **WHEN** the build gate runs for a change name that has no folder, or for a change without scenarios
- **THEN** the gate fails and says the change does not exist or has no scenarios
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build fails when the change folder is missing or has no scenarios"`

### Requirement: The approved spec is pinned

The system SHALL record a fingerprint of the change's delta specs when the user approves the design, and SHALL refuse to leave the build stage when the specs no longer match it. Files of the change outside its delta specs SHALL NOT affect the fingerprint. Edits that only add, remove or change whitespace, including blank lines and line breaks, SHALL NOT affect the fingerprint. Any change to the words of a delta spec SHALL change it.

#### Scenario: A check is weakened after approval

- **WHEN** a scenario's "Verified by" command is edited after the design was approved
- **THEN** the build gate fails and says the specs changed after approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build fails when the spec changed after the design was approved"`

#### Scenario: Ticking off tasks does not break the approval

- **WHEN** the change's tasks file is edited after approval
- **THEN** the fingerprint is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the spec fingerprint ignores files outside the delta specs"`

#### Scenario: Formatting the spec does not break the approval

- **WHEN** after approval a delta spec gets a blank line after every heading, trailing spaces, and one sentence wrapped onto two lines, as a formatter would do
- **THEN** the fingerprint is unchanged and the build gate does not say the specs changed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the spec fingerprint ignores whitespace and blank lines"`

#### Scenario: A wording change still breaks the approval

- **WHEN** after approval one word in a scenario's THEN line is replaced
- **THEN** the fingerprint changes and the build gate says the specs changed after approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the spec fingerprint changes when a scenario's wording changes"`

### Requirement: The pull request must be open

The system SHALL treat a closed or merged pull request as no pull request when checking that work is pushed.

#### Scenario: Closed pull request

- **WHEN** the branch's pull request is closed or merged
- **THEN** the pushed check fails and says the pull request is not open
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "a closed or merged pull request does not count as an open one"`

### Requirement: Check runs are recorded on clean code

The system SHALL record every scenario check that a gate or `amend_contract` runs in a check ledger, `.pi/task/checks.json` in the worktree. Each entry SHALL hold the command, its exit code and the tree hash of HEAD (`git rev-parse HEAD^{tree}`). A run SHALL be recorded only when the worktree is clean and HEAD's tree is the same both before and after the run.

#### Scenario: Runs are recorded only on a clean worktree

- **WHEN** the checks `true` and `exit 3` run in a clean worktree
- **THEN** the ledger has one entry for each, with exit codes 0 and 3 and the tree hash of HEAD
- **AND** when an untracked file is then added and `true` runs again, `true` is run and the ledger is unchanged
- **AND** when the untracked file is removed and the check `touch late.txt` runs, it leaves no entry
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "check runs are recorded with their tree only when the worktree is clean"`
