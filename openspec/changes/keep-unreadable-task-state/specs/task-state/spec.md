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

## ADDED Requirements

### Requirement: Unreadable task state is kept and reported

When `.pi/task/state.json` in a task worktree of an OpenSpec project exists but cannot be read, the lifecycle SHALL NOT write over it, SHALL refuse `set_stage` until it is fixed, SHALL keep guarding edits as in stage discuss, and SHALL tell the user and the model which file cannot be read and why.

#### Scenario: Unreadable task state is reported and kept

- **WHEN** `.pi/task/state.json` in a linked worktree of a repository with `openspec/config.yaml` is not valid JSON, and the user sends a message, the model then calls `set_stage` and tries to edit a file outside `openspec/`, `backlog/` and `.pi/task/`
- **THEN** the turn's result carries a displayed message that names the state file and says it cannot be read, the system prompt and the dock status carry the same warning, a second turn shows no second message, `set_stage` refuses and says the state file cannot be read, the edit is refused as in stage discuss, and the state file still holds its original bytes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/unreadable-state.test.ts "unreadable task state is reported and kept"`
