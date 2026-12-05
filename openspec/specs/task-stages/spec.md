# task-stages Specification

## Purpose

Defines the stages every task passes through and how threads are named, so the current role and stage are visible in the sidebar and no stage can be skipped.

## Requirements

### Requirement: Stage order

The system SHALL move a task through the stages discuss, design, build, pr, review, monitor and done, forward one stage at a time, and SHALL allow going back to any earlier stage.

#### Scenario: Stages cannot be skipped

- **WHEN** a task in discuss is moved to build
- **THEN** the move is refused and the reply names design as the next stage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/stages.test.ts "a task moves forward one stage at a time"`

#### Scenario: Going back is allowed

- **WHEN** a task in build is moved to design
- **THEN** the move is accepted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/stages.test.ts "a task can always go back to an earlier stage"`

### Requirement: Thread names show role and stage

The system SHALL name a worker thread by its role and task, and the lead thread by the task's stage and name.

#### Scenario: Worker thread name

- **WHEN** a reviewer works on the task "bump pi"
- **THEN** its thread is named "Reviewer: bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "worker threads are named by role and task"`

#### Scenario: Lead thread name

- **WHEN** the task "bump pi" is in the design stage
- **THEN** the lead thread is named "[Design] bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the lead thread is named by stage and task"`
