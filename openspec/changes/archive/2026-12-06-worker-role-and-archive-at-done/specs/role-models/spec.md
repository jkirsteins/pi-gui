## MODIFIED Requirements

### Requirement: A thread's role is assigned once

The system SHALL make a thread that receives no brief the task lead, SHALL assign a briefed thread the role in its brief, and SHALL never change a role once assigned. The role SHALL be decided by the thread's first message, also when the plugin first handles the thread at a later message (for example because the plugin was not running when the first message arrived). A thread whose first message is a brief SHALL NOT become a lead.

#### Scenario: Unbriefed thread

- **WHEN** a thread's first message has no brief header
- **THEN** the thread is the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a thread started without a brief leads the task"`

#### Scenario: Briefed thread

- **WHEN** a thread's first message starts with a valid header
- **THEN** it gets that role, task and effort
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a valid brief assigns its role, task and effort"`

#### Scenario: Later messages

- **WHEN** a thread that has a role receives a message with another header
- **THEN** its role is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "an assigned role never changes, whatever later messages say"`

#### Scenario: Brief handled late

- **WHEN** a thread in a task worktree has no saved role, its first saved message is `Role: implementer | Effort: medium | Task: Ship it` followed by brief text, and it then receives the plain message "Review fix round 1"
- **THEN** the thread is assigned the implementer role with task "Ship it" and effort medium, the implementer model from the role table is set, the thread is named "Implementer: Ship it", the saved role entry says implementer, and the thread is not the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a thread whose first message was a brief takes that role at a later message"`

#### Scenario: Plain first message handled late

- **WHEN** a thread in a task worktree has no saved role, its first saved message is the plain text "Fix the sidebar", and it then receives a message starting with `Role: reviewer | Effort: medium | Task: Ship it`
- **THEN** the thread is the lead and not a reviewer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a thread whose first message was plain leads even if a later message is a brief"`
