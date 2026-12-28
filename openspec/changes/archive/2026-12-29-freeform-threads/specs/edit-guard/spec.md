## ADDED Requirements

### Requirement: The designer edits only openspec/ and files outside the worktree

The system SHALL let the designer edit files under `openspec/` in the worktree and files outside it, and refuse its edits to every other file in the worktree. From build onwards, except in review, the system SHALL refuse the designer's edits to a change's delta specs (`openspec/changes/<name>/specs/`), because the user approved them.

#### Scenario: Designer edit rules

- **WHEN** the designer edits files at the design stage and at the build stage
- **THEN** files under `openspec/` and outside the worktree are allowed, and files under `src/` and `backlog/` and in the lifecycle's task folder are not
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the designer can edit only openspec/ in the worktree, at every stage"`

#### Scenario: A designer thread is held to the spec

- **WHEN** a thread started with a designer brief calls `edit` on a file under `openspec/` and then on a file under `src/` while the stage is design
- **THEN** the first call is not blocked, and the second is blocked with a reason that names `openspec/`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/role-guard.test.ts "a designer thread may edit the spec and is refused elsewhere in the worktree"`

#### Scenario: Approved specs are frozen for the designer

- **WHEN** the designer edits `openspec/changes/x/specs/a/spec.md` at each stage from discuss to done
- **THEN** the edit is allowed at discuss, design and review, and refused at build, pr, monitor and done
- **AND** at every stage from build to done, the designer may edit `openspec/changes/x/tasks.md`, `openspec/changes/x/design.md` and `openspec/changes/archive/2026-01-01-x/specs/a/spec.md`
- **AND** at review, the implementer, the reviewer, the babysitter and a thread with no role may still edit `openspec/changes/x/specs/a/spec.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "after approval the designer may edit the change's specs only in review, and may always write a fix plan"`


## REMOVED Requirements

### Requirement: The designer edits only the spec

**Reason**: Its two Plan file scenarios go away with Plan, and OpenSpec cannot drop a scenario from a MODIFIED requirement.

**Migration**: The requirement "The designer edits only openspec/ and files outside the worktree" holds the same rule and its three other scenarios, word for word.
