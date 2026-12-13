# Spec Delta

## MODIFIED Requirements

### Requirement: A Plan task needs a written plan before build

Before a Plan task enters build, the system SHALL require the plan file in the lifecycle's task folder to exist and to hold more than whitespace. Nothing else about the plan or the worktree SHALL be checked.

#### Scenario: Missing or blank plan

- **WHEN** the plan design gate runs in a worktree with no plan file, and again with a plan file that holds only spaces and blank lines
- **THEN** it fails both times with one failure that names the plan file's path relative to the worktree
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the plan gate fails when the plan file is missing or blank"`

#### Scenario: Any written plan passes

- **WHEN** the plan file holds the single line "Delete the flaky retry helper." and the worktree also has an untracked `openspec/changes/greeting/proposal.md`
- **THEN** the gate passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "any written plan passes the plan gate"`
