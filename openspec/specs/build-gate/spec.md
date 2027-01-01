# build-gate Specification

## Purpose

Defines what must hold before a pull request is marked ready: every scenario's check passes when run again and no work is left only on the local machine.

## Requirements

### Requirement: Every check passes when run again

The system SHALL run the check command that the change's `tasks.md` maps to each scenario before a pull request is marked ready, and SHALL refuse when any command fails, naming the scenario and showing the output. A command SHALL NOT run again when the check ledger shows it passed on the same code: the worktree is clean, and HEAD's tree differs from the recorded tree only under `openspec/`.

#### Scenario: All checks pass

- **WHEN** everything is pushed and every check exits zero
- **THEN** the gate passes

#### Scenario: A failing check blocks the gate

- **WHEN** one scenario's check exits non-zero
- **THEN** the gate fails, names that scenario and shows the check's output

#### Scenario: A shared check runs once

- **WHEN** two scenarios name the same command
- **THEN** the command is run once

#### Scenario: A check that passed on the same code is not run again

- **WHEN** in a clean worktree of a git repository whose branch is pushed and whose pull request is open, the pr gate passes for a change `x` with one scenario
- **AND** the pr gate runs again with nothing changed, then the review log is cleared, the pull request is marked ready, and the monitor gate runs
- **AND** the change folder is moved to `openspec/changes/archive/2026-01-01-x/` in a commit that changes nothing else, it is pushed, and the monitor gate runs again
- **THEN** the scenario's check ran exactly once, in the first pr gate, and every gate passed

### Requirement: Nothing is left unpushed

The system SHALL refuse to leave the build stage while the worktree has uncommitted changes, the branch has never been pushed, commits are missing from the remote, or no pull request exists for the branch.

#### Scenario: Uncommitted changes

- **WHEN** the worktree has a modified file
- **THEN** the pushed check fails and says there are uncommitted changes

#### Scenario: Branch never pushed

- **WHEN** the branch has no upstream
- **THEN** the pushed check fails and says the branch has never been pushed

#### Scenario: Commits not on the remote

- **WHEN** two commits are ahead of the remote branch
- **THEN** the pushed check fails and names the count

#### Scenario: No pull request

- **WHEN** no pull request exists for the branch
- **THEN** the pushed check fails and says so

### Requirement: The build gate needs something to check

The system SHALL refuse to leave the build stage when the task's change folder does not exist, or when the change has no scenarios and is not marked as having no specs.

#### Scenario: Missing or empty change

- **WHEN** the build gate runs for a change name that has no folder, or for a change that has no scenarios and is not marked as having no specs
- **THEN** the gate fails and says the change does not exist or has no scenarios

#### Scenario: A change without specs leaves build

- **WHEN** the build gate runs for an approved change that is marked as having no specs, and everything is pushed
- **THEN** the gate passes

### Requirement: The approved spec is pinned

The system SHALL record a fingerprint of the change's contract on design approval, and SHALL refuse to leave the build stage when the contract no longer matches it. The contract is the delta specs, the review bar and the mappings in `tasks.md`. The approved copy SHALL hold all three. An edit that only changes whitespace SHALL NOT change the fingerprint, unless it changes which command a scenario maps to. Any other change to the contract SHALL change it.

#### Scenario: A check is weakened after approval

- **WHEN** after approval the command that `tasks.md` maps to a scenario is edited, and nothing else changes
- **AND** in a second case `tasks.md` has a mapping of a scenario and, separated by blank lines, an indented mapping of the same scenario that the gates do not read, and after approval only their indentation is swapped
- **THEN** in both cases the fingerprint changes, and the build gate fails and says the specs changed after approval

#### Scenario: Ticking off tasks does not break the approval

- **WHEN** after approval a task in `tasks.md` is ticked, a task is added above the `## Scenario checks` section, and a `## Review fix round 1` section is added after it that holds a line in the form of a scenario mapping
- **THEN** the fingerprint is unchanged

#### Scenario: Formatting the spec does not break the approval

- **WHEN** after approval a delta spec gets a blank line after every heading, trailing spaces, and one sentence wrapped onto two lines, as a formatter would do
- **THEN** the fingerprint is unchanged and the build gate does not say the specs changed

#### Scenario: A wording change still breaks the approval

- **WHEN** after approval one word in a scenario's THEN line is replaced
- **THEN** the fingerprint changes and the build gate says the specs changed after approval

### Requirement: The pull request must be open

The system SHALL treat a closed or merged pull request as no pull request when checking that work is pushed.

#### Scenario: Closed pull request

- **WHEN** the branch's pull request is closed or merged
- **THEN** the pushed check fails and says the pull request is not open

### Requirement: Check runs are recorded on clean code

The system SHALL record every scenario check that a gate or `amend_contract` runs in a check ledger in the lifecycle's task folder. Each entry SHALL hold the command, its exit code and the tree hash of HEAD (`git rev-parse HEAD^{tree}`). A run SHALL be recorded only when the worktree is clean and HEAD's tree is the same both before and after the run.

#### Scenario: Runs are recorded only on a clean worktree

- **WHEN** the checks `true` and `exit 3` run in a clean worktree
- **THEN** the ledger has one entry for each, with exit codes 0 and 3 and the tree hash of HEAD
- **AND** when an untracked file is then added and `true` runs again, `true` is run and the ledger is unchanged
- **AND** when the untracked file is removed and the check `touch late.txt` runs, it leaves no entry
