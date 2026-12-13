# edit-guard Specification

## Purpose

Keeps code from being written before the design is approved, while leaving the spec, the backlog and scratch spikes editable.

## Requirements

### Requirement: No code edits before approval

The system SHALL refuse edits to files in the task's worktree during the discuss and design stages, except under `openspec/`, `backlog/` and the lifecycle's task folder. These exceptions SHALL NOT apply to the lead, which edits nothing, or to the designer, which edits only `openspec/`.

#### Scenario: Code is refused before approval

- **WHEN** the stage is design and a file under `src/` in the worktree is edited by any role
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "before approval, code inside the worktree cannot be edited"`

#### Scenario: The spec and backlog stay editable

- **WHEN** the stage is design and a file under `openspec/`, `backlog/` or the lifecycle's task folder (other than the state file) is edited by a thread that is neither the lead nor the designer
- **THEN** the edit is allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "before approval, the spec, backlog and task state can be edited"`

#### Scenario: Look-alike folders are not exempt

- **WHEN** the stage is design and a file under `openspec-extra/` is edited by any role, the designer included
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "a folder that merely starts with an allowed name is not allowed"`

### Requirement: Spikes stay possible

The system SHALL allow edits outside the worktree at every stage for every role except the lead, so an assumption can be tested in a scratch folder before design.

#### Scenario: Scratch folder

- **WHEN** the stage is design and a file in a temporary folder outside the worktree is edited by the designer, the implementer, or a thread with no role
- **THEN** the edit is allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "scratch files outside the worktree are allowed, so spikes can run before design"`

### Requirement: Editing opens with build

The system SHALL allow the implementer, the reviewer, the PR babysitter and a thread with no role every edit from the build stage onwards, except the task state file.

#### Scenario: After approval

- **WHEN** the stage is build or later and the implementer, reviewer, babysitter or a thread with no role edits a file
- **THEN** a file under `src/` can be edited
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "from build onwards everything can be edited"`

#### Scenario: An implementer thread edits code in build

- **WHEN** a thread started with an implementer brief calls `edit` on a file under `src/` in the worktree while the stage is build
- **THEN** the tool call is not blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/role-guard.test.ts "an implementer thread can edit code in build"`

### Requirement: The task state file is protected

The system SHALL refuse direct edits to the task state, the worker record and the check ledger at every stage, so the stage changes only through its gate, the worker record changes only through the plugin, and the check ledger holds only runs the plugin made, while other files in the lifecycle's task folder stay editable.

#### Scenario: Direct edit of the state file

- **WHEN** the state file is edited directly at any stage
- **THEN** the edit is not allowed, and the review log next to it can still be edited
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the task state file can never be edited directly, at any stage"`

#### Scenario: Direct edit of the worker record

- **WHEN** the worker record is edited directly at any stage
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the worker record can never be edited directly, at any stage"`

#### Scenario: Direct edit of the check ledger

- **WHEN** the check ledger is edited directly at any stage, by any role or a thread with no role
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the check ledger can never be edited directly, at any stage"`

### Requirement: The lead edits nothing

The system SHALL refuse every `edit` and `write` call from the lead, at every stage, for every path inside or outside the worktree. The refusal SHALL tell the lead that the designer writes the spec and the implementer writes everything else.

#### Scenario: Every lead edit is refused

- **WHEN** the lead edits a file under `openspec/`, `backlog/`, the lifecycle's task folder or `src/` in the worktree, or a file outside the worktree, at any stage from discuss to done
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the lead cannot edit any file at any stage, inside or outside the worktree"`

#### Scenario: A lead thread's edit tools are blocked

- **WHEN** a thread started without a brief calls `edit` on a file under `openspec/` while the stage is design, and calls `write` on a file under `src/` while the stage is build
- **THEN** both tool calls are blocked, and each reason names the designer and the implementer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/role-guard.test.ts "a lead thread's edit and write calls are blocked with a reason naming who edits instead"`

### Requirement: The designer edits only the spec

The system SHALL let the designer edit files under `openspec/` in the worktree and files outside it, and refuse its edits to every other file in the worktree. In a Plan task, the designer SHALL also be allowed to edit the plan file in the lifecycle's task folder. From build onwards, except in review, the system SHALL refuse the designer's edits to a change's delta specs (`openspec/changes/<name>/specs/`), because the user approved them.

#### Scenario: Designer edit rules

- **WHEN** the designer edits files at the design stage and at the build stage
- **THEN** files under `openspec/` and outside the worktree are allowed, and files under `src/` and `backlog/` and in the lifecycle's task folder are not
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the designer can edit only openspec/ in the worktree, at every stage"`

#### Scenario: A designer thread is held to the spec

- **WHEN** a thread started with a designer brief calls `edit` on a file under `openspec/` and then on a file under `src/` while the stage is design
- **THEN** the first call is not blocked, and the second is blocked with a reason that names `openspec/`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/role-guard.test.ts "a designer thread may edit the spec and is refused elsewhere in the worktree"`

#### Scenario: Plan file rules for the designer

- **WHEN** the designer edits the plan file and the review log in the task folder at the design stage, once in a Plan task and once in a Spec task
- **THEN** in the Plan task the plan file is allowed and the review log is not; in the Spec task neither is allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "in a Plan task the designer may edit the plan file and nothing else in the task folder"`

#### Scenario: A designer thread writes the plan

- **WHEN** a thread started with a designer brief calls `write` on the plan file and then `edit` on a file under `src/` while the task is a Plan in stage design
- **THEN** the first call is not blocked, and the second is blocked with a reason that names `openspec/` and the plan file
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/role-guard.test.ts "a designer thread in a Plan task may write the plan file and is refused elsewhere"`

#### Scenario: Approved specs are frozen for the designer

- **WHEN** the designer edits `openspec/changes/x/specs/a/spec.md` at each stage from discuss to done
- **THEN** the edit is allowed at discuss, design and review, and refused at build, pr, monitor and done
- **AND** at every stage from build to done, the designer may edit `openspec/changes/x/tasks.md`, `openspec/changes/x/design.md` and `openspec/changes/archive/2026-01-01-x/specs/a/spec.md`, and in a Plan task the plan file
- **AND** at review, the implementer, the reviewer, the babysitter and a thread with no role may still edit `openspec/changes/x/specs/a/spec.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "after approval the designer may edit the change's specs only in review, and may always write a fix plan"`

### Requirement: A helper edits nothing in the worktree

The system SHALL refuse every `edit` and `write` call from a helper thread to a path inside the task worktree, at every stage. The refusal reason SHALL name the helper and say that scratch files go outside the worktree. The system SHALL allow a helper's `edit` and `write` calls to paths outside the worktree.

#### Scenario: Helper edit rules

- **WHEN** a helper thread calls `edit` and `write` on `src/a.ts`, `openspec/changes/x/proposal.md` and `backlog/tasks/t.md` in the worktree, and `write` on a file in a temporary folder outside the worktree, once at stage design and once at stage build
- **THEN** every call inside the worktree is blocked with a reason that contains "helper" and "outside the worktree", and both calls outside the worktree are not blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-helpers.test.ts "a helper thread cannot edit or write inside the worktree but can write outside it"`
