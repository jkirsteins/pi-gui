# design-gate Specification

## Purpose

Defines what a design must satisfy before building starts, so every acceptance criterion can be checked by running a command and the lead can always drive the work to completion.

## Requirements

### Requirement: Every scenario has a runnable check

The system SHALL refuse to start building while any scenario of the change lacks a "Verified by" command, and SHALL name the file and line of each such scenario.

#### Scenario: A scenario without a check blocks the gate

- **WHEN** one of two scenarios has no "Verified by" line
- **THEN** the gate fails with one failure that names that scenario's file and line
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails with one line per scenario that has no check, naming file and line"`

#### Scenario: A complete change passes

- **WHEN** the change validates and every scenario has a check
- **THEN** the gate passes with no failures
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design passes when the spec validates and every scenario has a check"`

### Requirement: The change must validate

The system SHALL refuse to start building when `openspec validate <change> --strict` fails, when the change does not exist, or when it has no scenarios.

#### Scenario: Validation failure is reported

- **WHEN** OpenSpec's strict validation fails
- **THEN** the gate fails and repeats OpenSpec's message
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails when openspec validation fails, and says why"`

#### Scenario: Missing or empty change

- **WHEN** the change folder does not exist, or it has no scenarios
- **THEN** the gate fails
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails when the change does not exist or has no scenarios"`

### Requirement: Independent checklist check

The system SHALL put the design to a fresh model with a fixed checklist, and SHALL treat anything other than a clear passing verdict as a failure.

#### Scenario: The checklist asks whether checks can fail and need no human

- **WHEN** the design checklist is built
- **THEN** it asks whether each check could fail and whether it runs without a human
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "the design checklist asks whether each check could fail and needs no human"`

#### Scenario: An unclear reply fails

- **WHEN** the model's reply is not a verdict
- **THEN** the gate fails with one failure
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "a reply that is not a verdict fails the gate"`

#### Scenario: Pass with listed failures does not pass

- **WHEN** the verdict says pass but lists a failure
- **THEN** the gate fails
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "a verdict that says pass but lists failures does not pass"`

#### Scenario: A failed model call fails the gate

- **WHEN** the model call throws
- **THEN** the gate fails and reports the error
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "a model call that throws fails the gate with the error"`

### Requirement: The approval request shows the design

The system SHALL show, in the request to approve a design, what the change says it changes and every scenario with the command that proves it, and SHALL keep the request readable when the proposal is long or missing.

#### Scenario: Proposal and scenarios

- **WHEN** a change has a proposal with a "What Changes" section and two scenarios
- **THEN** the request shows that section, both scenarios under their requirement with their commands, the scenario count and the change's path, and leaves out the other proposal sections
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the approval summary shows what changes and every scenario with its check"`

#### Scenario: Missing or long proposal

- **WHEN** a change has no proposal, or its "What Changes" section is very long
- **THEN** the scenarios are still listed, and a long section is cut with a pointer to the proposal
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a change without a proposal still lists its scenarios, and a long proposal is cut"`

#### Scenario: Markdown that could break the request

- **WHEN** the long section is cut inside a code block, or a scenario's command contains a backtick
- **THEN** the code block is closed so the scenarios after it render normally, and the command is still shown as code
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a proposal cut inside a code block does not swallow the rest of the summary"`
