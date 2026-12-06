# Spec Delta

## Purpose

The task lifecycle runs in every task worktree of an OpenSpec project without any install, and when it should apply but cannot, the thread and the user are told so instead of the thread silently running without it.

## ADDED Requirements

### Requirement: A task worktree runs under the lifecycle without any install

pi-gui SHALL run a thread started in a linked worktree of a repository that has `openspec/config.yaml` under the lifecycle, with the thread as task lead, when the user's pi settings install no packages.

#### Scenario: A thread in a task worktree of an OpenSpec project runs under the lifecycle with no package installed

- **WHEN** the app starts with an agent folder whose settings install no packages, and the user sends a message in a new thread in a linked worktree of a git repository that has `openspec/config.yaml`
- **THEN** the model request carries the `set_stage` tool, its system prompt contains the "# Task state" section with stage discuss, the thread shows the "Lifecycle: role Lead" announcement, and the worktree has `.pi/task/state.json` with stage discuss
- **Verified by:** `pnpm --dir apps/desktop run test:core:extensions -g "a thread in a task worktree of an OpenSpec project runs under the lifecycle with no package installed"`

### Requirement: The lifecycle says when it should apply but cannot

When a thread runs in a linked worktree of a repository that has `openspec/config.yaml` and the lifecycle cannot do its work there, the plugin SHALL tell both the user and the model: the thread shows a lifecycle message starting with "Lifecycle cannot run" once per problem, the dock shows the warning, and the system prompt of every turn says what the thread runs without. The plugin SHALL NOT throw from its factory. Outside such worktrees it SHALL show none of this.

#### Scenario: Unreadable assets give a warning instead of a load error

- **WHEN** the lifecycle is created with an asset folder that has no `roles.json` or is missing a prompt file, and a turn starts in a linked worktree of a repository with `openspec/config.yaml`
- **THEN** creating it does not throw, it registers no tools, the turn's result carries a displayed message starting with "Lifecycle cannot run" that names the unreadable file, the system prompt gains the same warning, the dock status shows it, a second turn shows no second message, and a turn in a folder that is not a task worktree gets no warning
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/failures.test.ts "unreadable assets give a warning instead of a load error"`

#### Scenario: A git failure in a task worktree is reported and retried

- **WHEN** `git` cannot run while a turn starts in a linked worktree of a repository with `openspec/config.yaml`, and `git` works again for the next turn
- **THEN** the first turn's result carries a displayed message starting with "Lifecycle cannot run" that says git failed, and the next turn's system prompt contains the "# Task state" section
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/failures.test.ts "a git failure in a task worktree is reported and retried"`

#### Scenario: Unreadable task state is reported and kept

- **WHEN** `.pi/task/state.json` in a linked worktree of a repository with `openspec/config.yaml` is not valid JSON, and the user sends a message, the model then calls `set_stage` and tries to edit a file outside `openspec/`, `backlog/` and `.pi/task/`
- **THEN** the turn's result carries a displayed message starting with "Lifecycle cannot run" that names the state file, `set_stage` refuses and says the state file cannot be read, the edit is refused as in stage discuss, and the state file still holds its original bytes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/failures.test.ts "unreadable task state is reported and kept"`

### Requirement: Repository checks still pass

The repository's full check SHALL pass with these changes.

#### Scenario: pnpm check passes

- **WHEN** `pnpm check` runs at the root of the repository with dependencies installed
- **THEN** every step passes and the command exits 0
- **Verified by:** `pnpm check`
