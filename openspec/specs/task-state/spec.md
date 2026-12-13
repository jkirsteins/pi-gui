# task-state Specification

## Purpose

Defines where a task's state is kept and how a task worktree is told apart from the primary checkout, so a task survives restarts and the lifecycle only applies where a task is being worked on.

## Requirements

### Requirement: Task worktrees are recognised

The system SHALL treat a linked git worktree as a task worktree and the repository's primary checkout as not one, and SHALL know a worktree's primary checkout.

#### Scenario: Primary checkout

- **WHEN** the folder is the repository's primary checkout
- **THEN** it is not a task worktree
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "the primary checkout is not a task worktree"`

#### Scenario: Linked worktree

- **WHEN** the folder was created with `git worktree add`
- **THEN** it is a task worktree and its primary checkout is the original repository folder
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a git worktree is a task worktree and knows its primary checkout"`

#### Scenario: Not a repository

- **WHEN** the folder is not inside a git repository
- **THEN** there is no checkout and the lifecycle stays inactive
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a folder that is not in a git repository has no checkout"`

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

### Requirement: An approved task is tied to its change

The system SHALL refuse to switch a task to a different OpenSpec change from the build stage onwards, and SHALL keep the fingerprint of the approved spec in the task state.

#### Scenario: Swapping the change after approval

- **WHEN** a task in build or later is given a different change name
- **THEN** the request is refused and says to go back to design
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "the change cannot be swapped once the design is approved"`

#### Scenario: Fingerprint in state

- **WHEN** state is written with the approved spec's fingerprint
- **THEN** it is read back
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a state file can carry the fingerprint of the approved spec"`

### Requirement: Pull request base

The system SHALL take the branch pull requests target from `openspec/lifecycle.json` when the repository has one, otherwise from the branch the primary checkout is on, and SHALL give no base when the primary checkout is detached.

#### Scenario: Pinned base

- **WHEN** `openspec/lifecycle.json` names the base "jk" and the primary checkout is on "main"
- **THEN** the base is "jk", and without the file it is "main"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "the pull request base comes from the repository's lifecycle file when it has one"`

#### Scenario: Detached primary checkout

- **WHEN** the primary checkout's branch reads "HEAD" or is empty
- **THEN** there is no base
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a detached primary checkout gives no base instead of the word HEAD"`

### Requirement: A task started under the old location keeps its state

When a checkout still has lifecycle state in the old location inside pi's `.pi/` folder, the lifecycle SHALL move all of that task's files to its own folder the first time it reads them, and SHALL keep them out of git. A folder in the old location without lifecycle state SHALL be left alone.

#### Scenario: Old task files move on first read and stay out of git

- **WHEN** a repository whose ignore rules cover only the old location has a task's state, worker record, review log and an approved spec copy in the old location, and the task state is read
- **THEN** the old state is read back, all four files are in the lifecycle's own folder, the old location is gone, and `git status --untracked-files=all` shows nothing
- **AND** in a repository whose old location holds a file but no task state, reading the state finds none and moves nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task files in the old .pi/task folder are moved to .pi-gui/bundled-plugins/lifecycle and kept out of git"`
