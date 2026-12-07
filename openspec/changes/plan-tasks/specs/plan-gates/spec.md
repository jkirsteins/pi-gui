## Purpose

Defines the gates of a Plan task, which work like an agent plan mode: the plan is written before any code changes, the user reads and approves it, then it is built and pushed.

## ADDED Requirements

### Requirement: A Plan task needs a written plan before build

Before a Plan task enters build, the system SHALL require the plan file (`plan.md` in the task folder) to exist and to hold more than whitespace. Nothing else about the plan or the worktree SHALL be checked, and no `openspec` command SHALL run.

#### Scenario: Missing or blank plan

- **WHEN** the plan design gate runs in a worktree with no plan file, and again with a plan file that holds only spaces and blank lines
- **THEN** it fails both times with one failure that names the plan file's path relative to the worktree
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the plan gate fails when the plan file is missing or blank"`

#### Scenario: Any written plan passes

- **WHEN** the plan file holds the single line "Delete the flaky retry helper." and the worktree also has an untracked `openspec/changes/greeting/proposal.md`
- **THEN** the gate passes, and it ran no command at all
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "any written plan passes the plan gate without running a command"`

### Requirement: The user approves the plan in full

When a Plan task moves to build and its plan gate passes, the system SHALL ask the user on a confirm card titled "Execute this plan: <task name>?" whose message is the whole plan file. No independent model check SHALL run. Only a confirmed card SHALL move the task to build. Moving the task back to discuss or design and then to build again SHALL ask again.

#### Scenario: Moving a Plan task to build asks with the whole plan

- **WHEN** a lead in a Plan task "Fix flaky tests" in stage design, with a plan file, calls `set_stage` with stage build, once with the card declined and once confirmed
- **THEN** both times `confirm` was called with the title "Execute this plan: Fix flaky tests?" and the plan file's full text as its message, and the gate model was never called
- **AND** after the decline the stage is design; after the confirm it is build
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-plan-approval.test.ts "set_stage shows the whole plan for approval and moves to build only when confirmed"`

### Requirement: A Plan task's pull request gate needs only pushed work

Before a Plan task enters the pr stage, the system SHALL require what it requires of every task's work: a clean worktree, a branch on the remote with no unpushed commits, and an open pull request. It SHALL run no check taken from the plan and no independent scope check.

#### Scenario: Pushed work is enough

- **WHEN** a lead in a Plan task in stage build calls `set_stage` with stage pr while the worktree has an uncommitted file; then the file is committed and pushed to a local bare remote, a fake `gh` first on `PATH` prints an open draft pull request, and `set_stage` with stage pr is called again
- **THEN** the first call is refused, says there are uncommitted changes, and leaves the stage at build
- **AND** the second call moves the task to pr, and the gate model was never called
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-plan-approval.test.ts "a Plan task enters pr with pushed work and an open pull request, without checks"`
