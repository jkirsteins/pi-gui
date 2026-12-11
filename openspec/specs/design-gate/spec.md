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

### Requirement: The Specs tab carries an outline without the spec headings

The system SHALL attach to the approval request's Specs tab, next to its markdown, an outline of the change's specs: one group per capability, one item per requirement and one detail per scenario, titled by name without the "Requirement:" or "Scenario:" prefix. The outline SHALL leave out each file's title line, the "Purpose" heading and the "ADDED", "MODIFIED" and "REMOVED Requirements" headings, keep all other text, and mark modified and removed requirements with a badge.

#### Scenario: A change with added, modified, removed and renamed requirements

- **WHEN** a change has a capability "farewell" whose spec has the title line "# Spec Delta", a "Purpose" section, one added requirement with two scenarios and one modified requirement with one scenario, and a capability "greeting" with one removed requirement and then a "## RENAMED Requirements" section with a FROM line and a TO line
- **THEN** the Specs tab keeps its markdown, and its outline has the groups "farewell" and "greeting" in that order
- **AND** "farewell" has exactly the Purpose text as its text, and its items are the added requirement with no badge and the modified requirement with the badge "Modified", titled by their names
- **AND** the added requirement's text is its SHALL text, and its details are its two scenarios, titled by their names, with their WHEN, THEN and Verified by lines as text
- **AND** the "greeting" item has the badge "Removed", and the text of the "greeting" group is exactly the "## RENAMED Requirements" heading followed by its FROM and TO lines
- **AND** the detail noun is "scenario" in singular and "scenarios" in plural
- **AND** no title or text in the outline contains "Spec Delta", the line "## Purpose", or a line "## ADDED Requirements", "## MODIFIED Requirements" or "## REMOVED Requirements", and no item or detail title contains "Requirement:" or "Scenario:"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the Specs tab outlines each capability's requirements and scenarios without the spec headings"`

### Requirement: A change above the size threshold needs a size note

The size threshold is the constant `SIZE_NOTE_THRESHOLD` in `plugins/lifecycle/src/gates.ts`, now 12. The system SHALL refuse to start building when the change has more scenarios than the threshold and its `design.md` has no `## Size` section. The failure SHALL give the scenario count and ask for a `## Size` section that justifies one change or proposes epic slices. With the section, or at or below the threshold, this check SHALL pass.

#### Scenario: Above the threshold without a size note fails

- **WHEN** a valid change has `SIZE_NOTE_THRESHOLD` + 1 scenarios, each with a check, and no `design.md`
- **THEN** the gate fails with one failure that gives that count, names the threshold, and asks for a `## Size` section in `design.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails above the size threshold when design.md has no Size section"`

#### Scenario: A size note, or a change at the threshold, passes

- **WHEN** a valid change has `SIZE_NOTE_THRESHOLD` + 1 scenarios and a `design.md` with a `## Size` section, or has `SIZE_NOTE_THRESHOLD` scenarios and no `design.md`
- **THEN** the gate passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design passes above the size threshold with a Size section, and at the threshold without one"`

### Requirement: The checklist checks for redundant and unneeded scope

The design checklist SHALL include an item that fails when two scenarios prove the same behaviour, and an item that fails when a requirement or scenario does not serve the why the proposal states, such as one added for later, for a hypothetical need, or as an extension point.

#### Scenario: The checklist asks about redundant scenarios and scope beyond the why

- **WHEN** the design checklist is built
- **THEN** it contains the item "No two scenarios prove the same behaviour. A scenario whose WHEN and THEN only repeat another scenario's behaviour with different input fails this item."
- **AND** it contains the item "Every requirement serves the why the proposal states. A requirement or scenario added for later, for a hypothetical need, or as an extension point fails this item."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "the design checklist asks about redundant scenarios and scope beyond the proposal's why"`
