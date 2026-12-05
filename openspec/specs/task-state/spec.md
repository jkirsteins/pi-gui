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

The system SHALL keep a task's stage, name and change in `.pi/task/state.json` in the worktree, SHALL keep that folder out of git, and SHALL treat unreadable state as absent.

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

- **WHEN** the state file is not valid JSON
- **THEN** the state counts as absent
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "unreadable task state counts as absent"`
