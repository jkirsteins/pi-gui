# Spec Delta

## MODIFIED Requirements

### Requirement: Check runs are recorded on clean code

The system SHALL record every scenario check that a gate or `amend_contract` runs in a check ledger in the lifecycle's task folder. Each entry SHALL hold the command, its exit code and the tree hash of HEAD (`git rev-parse HEAD^{tree}`). A run SHALL be recorded only when the worktree is clean and HEAD's tree is the same both before and after the run.

#### Scenario: Runs are recorded only on a clean worktree

- **WHEN** the checks `true` and `exit 3` run in a clean worktree
- **THEN** the ledger has one entry for each, with exit codes 0 and 3 and the tree hash of HEAD
- **AND** when an untracked file is then added and `true` runs again, `true` is run and the ledger is unchanged
- **AND** when the untracked file is removed and the check `touch late.txt` runs, it leaves no entry
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "check runs are recorded with their tree only when the worktree is clean"`
