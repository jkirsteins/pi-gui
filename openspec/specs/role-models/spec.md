# role-models Specification

## Purpose

Decides which model and effort each agent role runs on, so implementation is always done on the cheaper model and judgment work on the stronger one, and defines how a worker thread is told its role.

## Requirements

### Requirement: Model by role

The system SHALL know exactly these roles: lead, designer, implementer, reviewer and PR babysitter. It SHALL run the implementer role on `claude-bridge/claude-sonnet-5-5` and every other role (lead, designer, reviewer, PR babysitter, gate check) on `claude-bridge/claude-opus-5-5`. Every role SHALL run through the `claude-bridge` provider, so usage counts against the Claude plan.

#### Scenario: Implementation runs on Sonnet and everything else on Opus

- **WHEN** the model for each role, including the designer, is looked up in the role table
- **THEN** the implementer resolves to `claude-sonnet-5-5` and every other role resolves to `claude-opus-5-5`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the implementer runs on Sonnet and every other role on Opus"`

#### Scenario: Every role uses the bridge

- **WHEN** the provider for each role, including the designer, is looked up in the role table
- **THEN** it is `claude-bridge` for every role
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "every role runs through the Claude Code bridge, so usage counts against the plan"`

#### Scenario: There is no verifier role

- **WHEN** the role list and the role table are read
- **THEN** the roles are exactly lead, designer, implementer, reviewer and babysitter, there is no verifier, and the role table has entries for those roles and the gate check only
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the roles are lead, designer, implementer, reviewer and babysitter, with no verifier"`

### Requirement: Effort defaults and choice

The system SHALL give every role a default effort, with the lead defaulting to high, and SHALL let the agent that starts a worker choose that worker's effort but never its model.

#### Scenario: The lead defaults to high effort

- **WHEN** the lead role is resolved without an explicit effort
- **THEN** its effort is `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the lead defaults to high effort"`

#### Scenario: A chosen effort changes effort only

- **WHEN** an implementer is resolved with effort `xhigh`
- **THEN** its effort is `xhigh` and its model is still `claude-sonnet-5-5`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a brief's effort replaces the table default but never the model"`

### Requirement: Brief header

The system SHALL read a worker thread's role, effort and task name from the first line of its brief, in the form `Role: <role> | Effort: <effort> | Task: <task name>`, and SHALL NOT treat a header found on any later line as a brief.

#### Scenario: A header on the first line is read

- **WHEN** a brief starts with `Role: implementer | Effort: low | Task: bump pi to 1.8`
- **THEN** the role is implementer, the effort is low and the task is "bump pi to 1.8"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a brief header on the first line gives role, effort and task"`

#### Scenario: A header further down is ignored

- **WHEN** a prompt quotes a header on its second line
- **THEN** the prompt is not treated as a brief
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a header that is not on the first line is ignored"`

### Requirement: Bad briefs are reported

The system SHALL report an unknown role, an unknown effort or a malformed header as an error instead of falling back to some model.

#### Scenario: Unknown role

- **WHEN** a brief names the role "wizard"
- **THEN** the result is an error that names "wizard"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "an unknown role is an error, not a silent fallback"`

#### Scenario: Unknown effort

- **WHEN** a brief names the effort "enormous"
- **THEN** the result is an error that names "enormous"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "an unknown effort is an error"`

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

### Requirement: A removed role is refused

The system SHALL refuse a brief that names the removed verifier role, and SHALL restore a thread whose saved role is no longer known as blocked, so it never becomes a lead and does no task work.

#### Scenario: A verifier brief is refused

- **WHEN** a brief starts with `Role: verifier | Effort: medium | Task: x`
- **THEN** the result is an error that names "verifier", and the thread that received it is blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a verifier brief is refused as an unknown role"`

#### Scenario: A saved verifier thread stays blocked

- **WHEN** a session holds the saved role `verifier` and the thread then receives a plain message
- **THEN** the restored assignment is blocked with an error that names "verifier", and after the plain message it is still blocked and not the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a thread that saved a removed role stays blocked and never becomes a lead"`

### Requirement: A designer brief starts a designer

The system SHALL give a thread whose brief starts with `Role: designer | Effort: <effort> | Task: <task>` the designer role, name it `Designer: <task>`, run it on `claude-bridge/claude-opus-5-5` with effort high unless the brief chooses another, and give it the designer instructions.

#### Scenario: The designer defaults to Opus at high effort

- **WHEN** the designer role is resolved without an explicit effort
- **THEN** its model is `claude-opus-5-5` and its effort is `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the designer runs on Opus with high effort by default"`

#### Scenario: A designer thread is named and instructed as a designer

- **WHEN** a thread in an active task worktree receives the first message `Role: designer | Effort: high | Task: Fix x` followed by a brief
- **THEN** the thread is named `Designer: Fix x`, and its system prompt contains the designer instructions (`# Your role: designer`) and not the lead's
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/role-guard.test.ts "a designer brief makes a designer thread with the designer instructions"`
