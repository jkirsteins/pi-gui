## ADDED Requirements

### Requirement: The approval request carries the change as tabs

The system SHALL attach to the request to approve a design one tab per part of the change, in this order: Proposal (proposal.md in full), Specs (every capability's spec under a heading naming the capability, labelled with the scenario count) and Design (design.md in full). A part the change does not have, or whose file is blank, SHALL get no tab.

#### Scenario: Proposal, specs and design

- **WHEN** a change has a proposal, two capabilities with three scenarios in total, and a design
- **THEN** the tabs are "Proposal", "Specs (3 scenarios)" and "Design" in that order, the Proposal and Design tabs hold those files uncut, and the Specs tab holds both capabilities' specs, each under a heading with its capability name
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the approval tabs are the proposal, the specs under their capability and the design"`

#### Scenario: Moving to build asks with the tabs

- **WHEN** the lead moves a task from design to build and the script gate and the independent check pass
- **THEN** the approval request carries the summary as its message and the change's tabs in its options, and confirming it moves the task to build
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-approval.test.ts "set_stage asks to approve the design with the change as tabs"`

#### Scenario: Change without a design

- **WHEN** a change has a proposal and one capability with one scenario, and no design.md
- **THEN** the tabs are "Proposal" and "Specs (1 scenario)", and there is no Design tab
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a change without a design has no Design tab"`

#### Scenario: Change without a proposal

- **WHEN** a change has one capability with two scenarios and a design, and no proposal.md
- **THEN** the tabs are "Specs (2 scenarios)" and "Design", so the request opens on the specs
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a change without a proposal opens on its specs"`

#### Scenario: Blank files

- **WHEN** a change's proposal.md is empty and its design.md holds only whitespace
- **THEN** neither gets a tab, and the only tab is the specs
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a blank proposal or design gets no tab"`

#### Scenario: Very long proposal

- **WHEN** the proposal is longer than the summary's cut-off
- **THEN** the Proposal tab holds the whole file, and the summary message is still cut with a pointer to the proposal
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a long proposal is whole in its tab and cut in the summary"`
