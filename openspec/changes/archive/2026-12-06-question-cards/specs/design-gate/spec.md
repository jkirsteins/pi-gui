## ADDED Requirements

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
