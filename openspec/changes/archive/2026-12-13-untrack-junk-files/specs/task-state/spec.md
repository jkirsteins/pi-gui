# Spec Delta

## ADDED Requirements

### Requirement: A task started under the old location keeps its state

When a checkout still has lifecycle state in the old location inside pi's `.pi/` folder, the lifecycle SHALL move all of that task's files to its own folder the first time it reads them, and SHALL keep them out of git. A folder in the old location without lifecycle state SHALL be left alone.

#### Scenario: Old task files move on first read and stay out of git

- **WHEN** a repository whose ignore rules cover only the old location has a task's state, worker record, review log and an approved spec copy in the old location, and the task state is read
- **THEN** the old state is read back, all four files are in the lifecycle's own folder, the old location is gone, and `git status --untracked-files=all` shows nothing
- **AND** in a repository whose old location holds a file but no task state, reading the state finds none and moves nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task files in the old .pi/task folder are moved to .pi-gui/bundled-plugins/lifecycle and kept out of git"`

## MODIFIED Requirements

### Requirement: Task state is local and survives restarts

The lifecycle SHALL keep a task's state (its stage, name and change) and its other per-task files in one folder that it owns, outside pi's project `.pi/` folder. It SHALL keep that folder out of git in any repository, including a new repository and a linked worktree, without changing the project's `.gitignore`. It SHALL treat unreadable state as absent.

#### Scenario: State round-trips

- **WHEN** state is written and read back
- **THEN** stage, task name and change are the same
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task state round-trips and is absent before it is written"`

#### Scenario: State is not committed

- **WHEN** state is written twice in a repository that has no `.gitignore`
- **THEN** the state is in the lifecycle's own folder, nothing is written under pi's `.pi/` folder, `git status` shows nothing, the ignore rule appears once, and the repository still has no `.gitignore`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task state is written to .pi-gui/bundled-plugins/lifecycle/state.json and kept out of git without a .gitignore"`

#### Scenario: State in a worktree is not committed

- **WHEN** state is written in a linked worktree
- **THEN** `git status` in that worktree shows nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task state written in a worktree is ignored through the shared git folder"`

#### Scenario: Corrupt state

- **WHEN** the state file is not valid JSON
- **THEN** the state counts as absent
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "unreadable task state counts as absent"`
