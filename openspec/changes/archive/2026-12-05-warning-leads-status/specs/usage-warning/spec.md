## ADDED Requirements

### Requirement: The warning leads the status line

The system SHALL show a thread's stage and its extra-usage warning in one status line with the warning first, SHALL show the stage alone when there is no warning, and SHALL keep each thread's status line separate.

#### Scenario: Warning before stage

- **WHEN** a thread in the build stage is billed extra usage
- **THEN** its status line reads the warning, then the stage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/dock.test.ts "a warning is put in front of the stage, so it is the first thing in the status line"`

#### Scenario: Stage alone

- **WHEN** a thread has a stage and no warning
- **THEN** its status line is the stage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/dock.test.ts "the status line shows the stage when nothing is wrong"`

#### Scenario: Warning without a stage

- **WHEN** a thread outside a task is billed extra usage
- **THEN** its status line is the warning
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/dock.test.ts "a warning shows even when the thread has no stage"`

#### Scenario: Cleared warning and separate threads

- **WHEN** the warning is cleared
- **THEN** the stage remains, and another thread's status line is unaffected
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/dock.test.ts "clearing the warning leaves the stage, and threads do not share state"`
