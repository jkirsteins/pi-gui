## ADDED Requirements

### Requirement: The approval request carries the change as tabs

The system SHALL attach to the request to approve a design one tab per part of the change, in this order: Proposal (proposal.md in full), Specs (every capability's spec under a heading naming the capability, labelled with the scenario count) and Design (design.md in full). A part the change does not have SHALL get no tab.

#### Scenario: Proposal, specs and design

- **WHEN** a change has a proposal, two capabilities with three scenarios in total, and a design
- **THEN** the tabs are "Proposal", "Specs (3 scenarios)" and "Design" in that order, the Proposal and Design tabs hold those files uncut, and the Specs tab holds both capabilities' specs, each under a heading with its capability name
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the approval tabs are the proposal, the specs under their capability and the design"`

#### Scenario: Change without a design

- **WHEN** a change has a proposal and one capability with one scenario, and no design.md
- **THEN** the tabs are "Proposal" and "Specs (1 scenario)", and there is no Design tab
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a change without a design has no Design tab"`

#### Scenario: Very long proposal

- **WHEN** the proposal is longer than the summary's cut-off
- **THEN** the Proposal tab holds the whole file, and the summary message is still cut with a pointer to the proposal
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a long proposal is whole in its tab and cut in the summary"`
