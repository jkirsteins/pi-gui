# role-models Specification

## Purpose

Decides which model and effort each agent role runs on, so implementation is always done on the cheaper model and judgment work on the stronger one, and defines how a worker thread is told its role.

## Requirements

### Requirement: Model by role

The system SHALL run the implementer role on `anthropic/claude-sonnet-5-5` and every other role (lead, verifier, reviewer, PR babysitter, gate check) on `anthropic/claude-opus-5-5`.

#### Scenario: Implementation runs on Sonnet and everything else on Opus

- **WHEN** the model for each role is looked up in the role table
- **THEN** the implementer resolves to `claude-sonnet-5-5` and every other role resolves to `claude-opus-5-5` from the `anthropic` provider
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the implementer runs on Sonnet and every other role on Opus"`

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
