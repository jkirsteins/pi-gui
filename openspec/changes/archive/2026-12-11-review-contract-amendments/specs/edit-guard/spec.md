## MODIFIED Requirements

### Requirement: The designer edits only the spec

The system SHALL let the designer edit files under `openspec/` in the worktree and files outside it, and refuse its edits to every other file in the worktree. In a Plan task, the designer SHALL also be allowed to edit the plan file (`plan.md` in the task folder). From build onwards, except in review, the system SHALL refuse the designer's edits to a change's delta specs (`openspec/changes/<name>/specs/`), because the user approved them.

#### Scenario: Designer edit rules

- **WHEN** the designer edits files at the design stage and at the build stage
- **THEN** files under `openspec/` and outside the worktree are allowed, and files under `src/`, `backlog/` and `.pi/task/` are not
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

### Requirement: The task state file is protected

The system SHALL refuse direct edits to `.pi/task/state.json`, `.pi/task/workers.json` and `.pi/task/checks.json` at every stage, so the stage changes only through its gate, the worker record changes only through the plugin, and the check ledger holds only runs the plugin made, while other files under `.pi/task/` stay editable.

#### Scenario: Direct edit of the state file

- **WHEN** the state file is edited directly at any stage
- **THEN** the edit is not allowed, and the review log next to it can still be edited
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the task state file can never be edited directly, at any stage"`

#### Scenario: Direct edit of the worker record

- **WHEN** `.pi/task/workers.json` is edited directly at any stage
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the worker record can never be edited directly, at any stage"`

#### Scenario: Direct edit of the check ledger

- **WHEN** `.pi/task/checks.json` is edited directly at any stage, by any role or a thread with no role
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the check ledger can never be edited directly, at any stage"`
