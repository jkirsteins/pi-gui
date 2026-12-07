## MODIFIED Requirements

### Requirement: The designer edits only the spec

The system SHALL let the designer edit files under `openspec/` in the worktree at every stage, and files outside the worktree, and SHALL refuse its edits to every other file in the worktree, including `backlog/` and `.pi/task/`. In a Plan task the designer SHALL also be allowed to edit the plan file (`plan.md` in the task folder), and no other file of the task folder.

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
