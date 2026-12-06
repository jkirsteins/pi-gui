# Spec Delta

## MODIFIED Requirements

### Requirement: Task state is local and survives restarts

The system SHALL keep a task's stage, name and change in `.pi/task/state.json` in the worktree, SHALL keep that folder out of git, and SHALL tell a missing state file apart from one that cannot be read, reporting why it cannot be read.

#### Scenario: State round-trips

- **WHEN** state is written and read back
- **THEN** stage, task name and change are the same
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task state round-trips and is absent before it is written"`

#### Scenario: State is not committed

- **WHEN** state is written twice in a repository
- **THEN** `git status` shows nothing and the ignore rule appears once
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task state is kept out of git, and the ignore rule is added once"`

#### Scenario: State in a worktree is not committed

- **WHEN** state is written in a linked worktree
- **THEN** `git status` in that worktree shows nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task state written in a worktree is ignored through the shared git folder"`

#### Scenario: Corrupt state

- **WHEN** the state file is not valid JSON, or holds an unknown stage
- **THEN** loading the state reports it as unreadable with a reason, not as missing, and a missing file is reported as missing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "unreadable task state is reported apart from missing state"`
