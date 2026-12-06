# edit-guard Specification

## Purpose

Keeps code from being written before the design is approved, while leaving the spec, the backlog and scratch spikes editable.

## Requirements

### Requirement: No code edits before approval

The system SHALL refuse edits to files in the task's worktree during the discuss and design stages, except under `openspec/`, `backlog/` and `.pi/task/`.

#### Scenario: Code is refused before approval

- **WHEN** the stage is design and a file under `src/` in the worktree is edited
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "before approval, code inside the worktree cannot be edited"`

#### Scenario: The spec and backlog stay editable

- **WHEN** the stage is design and a file under `openspec/` is edited
- **THEN** the edit is allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "before approval, the spec, backlog and task state can be edited"`

#### Scenario: Look-alike folders are not exempt

- **WHEN** the stage is design and a file under `openspec-extra/` is edited
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "a folder that merely starts with an allowed name is not allowed"`

### Requirement: Spikes stay possible

The system SHALL allow edits outside the worktree at every stage, so an assumption can be tested in a scratch folder before design.

#### Scenario: Scratch folder

- **WHEN** the stage is design and a file in a temporary folder outside the worktree is edited
- **THEN** the edit is allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "scratch files outside the worktree are allowed, so spikes can run before design"`

### Requirement: Editing opens with build

The system SHALL allow all edits from the build stage onwards.

#### Scenario: After approval

- **WHEN** the stage is build or later
- **THEN** a file under `src/` can be edited
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "from build onwards everything can be edited"`

### Requirement: The task state file is protected

The system SHALL refuse direct edits to `.pi/task/state.json` and `.pi/task/workers.json` at every stage, so the stage changes only through its gate and the worker record changes only through the plugin, while other files under `.pi/task/` stay editable.

#### Scenario: Direct edit of the state file

- **WHEN** the state file is edited directly at any stage
- **THEN** the edit is not allowed, and the review log next to it can still be edited
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the task state file can never be edited directly, at any stage"`

#### Scenario: Direct edit of the worker record

- **WHEN** `.pi/task/workers.json` is edited directly at any stage
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the worker record can never be edited directly, at any stage"`
