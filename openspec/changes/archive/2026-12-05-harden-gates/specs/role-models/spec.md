## ADDED Requirements

### Requirement: Decorated headers are read

The system SHALL read a brief header that is wrapped in backticks, bold markers or a quote mark.

#### Scenario: Header in backticks

- **WHEN** the first line of a brief is the header wrapped in backticks, bold markers or after a quote mark
- **THEN** role, effort and task are read as if it were plain
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a header wrapped in backticks or bold is still read"`

### Requirement: A thread's role is assigned once

The system SHALL make a thread that receives no brief the task lead, SHALL assign a briefed thread the role in its brief, and SHALL never change a role once assigned.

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

### Requirement: A bad brief blocks the thread

The system SHALL keep a thread whose brief could not be read without a role, SHALL NOT make it a lead on a later message, and SHALL assign its role when a corrected brief arrives.

#### Scenario: Plain message after a bad brief

- **WHEN** a thread got a brief naming an unknown role and then receives a plain message
- **THEN** it is still blocked and is not the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a bad brief blocks the thread and a later plain message does not make it a lead"`

#### Scenario: Corrected brief

- **WHEN** a blocked thread receives a valid header
- **THEN** it gets that role
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a corrected brief clears the block"`

#### Scenario: Roles saved by an older version

- **WHEN** a session holds a role saved in the older format
- **THEN** it is read as the same role, and unreadable data counts as no role
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a role saved by an older version of the plugin is still understood"`
