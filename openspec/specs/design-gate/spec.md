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

- **WHEN** a valid change has `SIZE_NOTE_THRESHOLD` + 1 scenarios, each with a check, and a `design.md` with a review bar and no `## Size` section
- **THEN** the gate fails with one failure that gives that count, names the threshold, and asks for a `## Size` section in `design.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails above the size threshold when design.md has no Size section"`

#### Scenario: A size note, or a change at the threshold, passes

- **WHEN** a valid change has `SIZE_NOTE_THRESHOLD` + 1 scenarios and a `design.md` with a review bar and a `## Size` section, or has `SIZE_NOTE_THRESHOLD` scenarios and a `design.md` with a review bar and no `## Size` section
- **THEN** the gate passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design passes above the size threshold with a Size section, and at the threshold without one"`

### Requirement: The checklist checks for redundant and unneeded scope

The design checklist SHALL include an item that fails when two scenarios prove the same behaviour, and an item that fails when a requirement or scenario does not serve the why the proposal states, such as one added for later, for a hypothetical need, or as an extension point.

#### Scenario: The checklist asks about redundant scenarios and scope beyond the why

- **WHEN** the design checklist is built
- **THEN** it contains the item "No two scenarios prove the same behaviour. A scenario whose WHEN and THEN only repeat another scenario's behaviour with different input fails this item."
- **AND** it contains the item "Every requirement serves the why the proposal states. A requirement or scenario added for later, for a hypothetical need, or as an extension point fails this item."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "the design checklist asks about redundant scenarios and scope beyond the proposal's why"`

### Requirement: Reopening an approved spec needs a reason

When the lead moves a task back to discuss or design while the task holds the fingerprint of an approved spec, the system SHALL refuse the move unless `set_stage` carries a non-empty `reason`. The system SHALL keep that reason in the task state as `reworkReason` until the user approves a design again. A task without an approved spec SHALL still move back without a reason.

#### Scenario: Going back to design after approval

- **WHEN** the user approved a task's design, the task is in build, and the lead calls `set_stage` with stage "design" and no reason, then calls it again with the reason "Review found a missing case"
- **THEN** the first call is refused, its reply asks for a reason, and the task stays in build with its approved fingerprint
- **AND** a call with stage "discuss" and no reason, made while the task is in build, is refused the same way
- **AND** the second call moves the task to design, the task state has `reworkReason` "Review found a missing case" and no approved fingerprint, and the copy of the approved specs is still on disk
- **AND** a moment later, a call with stage "design" and no reason, made while the task is already in design, is accepted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "going back to design after approval needs a reason and keeps the approved copy"`

### Requirement: Each approval keeps a copy of the approved specs

On each approval, the system SHALL save the change's specs to an approved copy in the lifecycle's task folder, replacing any earlier copy. The copy SHALL hold, as plain files, the texts of the spec files that the request showed; the design check, the request and the copy SHALL use one reading of the change. When a spec file changed after that reading, or the copy or the task state cannot be saved, the system SHALL keep the task in its stage, keep the earlier copy whole, and say why.

#### Scenario: A second approval replaces the copy

- **WHEN** the user approves a design with the capabilities "greeting" and "farewell", the lead goes back to design with a reason, the designer deletes "farewell" and edits "greeting", and the user approves again
- **THEN** after the first approval the approved copy holds both spec files with the same text as the change
- **AND** after the second approval it holds only the edited "greeting" spec, with the same text as the change, and no "farewell" folder
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "each approval saves a copy of the approved specs and replaces the last one"`

#### Scenario: The copy holds the text the card showed

- **WHEN** a capability's spec.md is a symbolic link and the user approves, and later the lead reopens the task, a capability with only REMOVED entries is added, and its reason is edited while the approval card is open
- **THEN** after the first approval the card's Specs tab shows the linked text, and the copy is a plain file with that text, and stays so after the link's target is edited
- **AND** the second call is refused with "The specs changed while the design was being approved", the task stays in design with its reason, and the copy is unchanged
- **AND** when a spec is edited during the design check and put back while the card is open, the card shows the text from before the edit, the task moves to build, and the copy holds that text
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "the approved copy holds the text the card showed"`

#### Scenario: A failed save changes nothing

- **WHEN** the user approves a reopened design, and either the new copy cannot be written, or an old copy left behind cannot be deleted, or the task state cannot be written
- **THEN** the reply says "The approved copy of the specs could not be saved" or "The task state could not be written", the task stays in design with its reason, and the copy from the earlier approval is still there with all its files
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "a failed save of the approved copy keeps the task in design with its previous copy"`

#### Scenario: A locked file in the earlier copy does not block approval

- **WHEN** a folder in the approved copy cannot be deleted, and the user approves a reopened design
- **THEN** the task moves to build and the copy holds the new texts
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "a locked file in the previous copy does not block the next approval"`

### Requirement: A re-approval request shows why and what changed

When a copy of approved specs exists for the task's change, the system SHALL title the approval request "Approve design: <task> (changed since approval)". The message SHALL start with the stored reason and the list of changes, before the usual summary. A first tab "Changes" SHALL carry the same, followed by the usual tabs. Approving SHALL clear the stored reason.

#### Scenario: Re-approval after a reopen

- **WHEN** the user approved a design, the lead went back to design with the reason "Review found a missing case", the designer added a scenario, and the lead calls `set_stage` with stage "build"
- **THEN** the card's title is "Approve design: <task> (changed since approval)"
- **AND** its message starts with "**Why it changes**", then the reason, then "**What changed since you approved it**" and an entry for the added scenario, and ends with the usual summary of the change
- **AND** its first tab is "Changes", whose outline's first group is "Why it changes" with the reason as its text, and its other tabs equal the usual tabs of the change
- **AND** after the user confirms, the task is in build and its state has no `reworkReason`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "a re-approval asks with the reason and the changes before the usual tabs"`

### Requirement: Changes are marked per requirement and scenario

The system SHALL compare the approved copy with the current specs, matching requirements and scenarios by name and ignoring whitespace. It SHALL mark each new, gone or different one "Added", "Removed" or "Changed", with the matching tone, and show a changed text as a `diff` block. A requirement's delta section (ADDED, MODIFIED or REMOVED) SHALL count as part of it. It SHALL leave out unchanged ones, and say so plainly when nothing changed.

#### Scenario: Added, removed and changed requirements and scenarios

- **WHEN** the approved copy and the current specs differ like this: one requirement is new, one is gone, one has a new SHALL text, one keeps its text but has one new, one gone and one edited scenario, one differs only in line breaks and spaces, and one is the same
- **THEN** the outline's items are the new requirement marked "Added", the edited requirements marked "Changed", and the gone requirement marked "Removed", each with the matching tone
- **AND** the requirement with a new SHALL text has a `diff` block with the old line starting with "-" and the new line starting with "+"
- **AND** the requirement with edited scenarios has exactly three details: the new scenario marked "Added", the edited one marked "Changed" with a `diff` block, and the gone one marked "Removed"
- **AND** neither the requirement that differs only in whitespace nor the same requirement appears in the outline or in the markdown
- **AND** the markdown lists the same entries as lines such as "- Added requirement: <name>" and "  - Changed scenario: <name>"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/design-changes.test.ts "the changes mark requirements and scenarios as added, removed or changed"`

#### Scenario: A requirement's delta section counts

- **WHEN** the approved copy and the current specs differ like this: "Moved" sits under ADDED in the copy and under MODIFIED now, with the same text and scenarios; "Reworded" sits under MODIFIED in the copy and under ADDED now, with a new SHALL text; "Dropped" is new and sits under REMOVED; "Kept" sat under REMOVED in the copy and is gone now
- **THEN** "Moved" is marked "Changed" with the tone `changed`, its text is exactly "Moved from ADDED to MODIFIED.", and it has no details
- **AND** "Reworded" is marked "Changed", and its text is "Moved from MODIFIED to ADDED.", a blank line and a `diff` block
- **AND** "Dropped" is marked "Removed" with the tone `removed`, and its text starts with "New under REMOVED: this change now deletes it."
- **AND** "Kept" is marked "Changed" with the tone `changed`, its text is exactly "No longer under REMOVED: this change no longer deletes it.", and it has no details
- **AND** the markdown has each of these notes as an indented line under its requirement's line, for example "- Removed requirement: Dropped" followed by "  New under REMOVED: this change now deletes it."
- **AND** in a second capability, "Wave" moved from ADDED to a section headed `## Removed Requirements` is marked "Changed" with "Moved from ADDED to REMOVED.", and a new bulleted removal line ``- `### Requirement: Legacy` `` is marked "Removed" with "New under REMOVED: this change now deletes it."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/design-changes.test.ts "a requirement's delta section counts in the comparison"`

#### Scenario: Nothing changed in the requirements

- **WHEN** the approved copy and the current specs have the same requirements and scenarios, and the reason is "Only the design changed"
- **THEN** the "Changes" tab's markdown and the start of the message say "No requirement or scenario changed since you approved it."
- **AND** the tab's outline has exactly two groups and no items: "Why it changes" with the reason, and "What changed" with that sentence
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/design-changes.test.ts "a reopened spec without requirement or scenario changes says so"`

### Requirement: A Spec change needs a review bar

The review bar is the text under the `## Review bar` heading of `design.md`, up to the next `## ` heading, matched in any letter case. The system SHALL refuse to start building a Spec task when the review bar is missing or blank. The failure SHALL name `design.md` and `## Review bar`. The script gate of `amend_contract` SHALL NOT need a review bar, so older tasks can still amend.

#### Scenario: A missing or blank review bar blocks the gate

- **WHEN** the design gate runs three times for a valid change whose scenarios all have checks: with no `design.md`; with a `design.md` that has a `## Decisions` section and no `## Review bar` section; and with a `design.md` whose `## Review bar` heading is followed directly by a `## Decisions` heading
- **THEN** each run fails with one failure, and that failure names `design.md` and `## Review bar`
- **AND** when the `design.md` has a `## review bar ` heading (lower case, with a trailing space) followed by the line "Logic only.", the gate passes
- **AND** the script gate in the form that `amend_contract` runs passes for the change with no `design.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails without a review bar and passes with one"`

### Requirement: The approval request shows the review bar

The system SHALL show the change's review bar, whole, in the request to approve a design. It SHALL come under the heading "Review bar", after the "What changes" section and before the acceptance criteria.

#### Scenario: The summary shows the review bar

- **WHEN** a change has a proposal with a "What Changes" section, one scenario, and a `design.md` whose `## Review bar` section holds "Logic and state only. Rendering is not verified." and is followed by a `## Decisions` section holding "Use a map."
- **THEN** the approval summary contains "**Review bar**" followed by "Logic and state only. Rendering is not verified."
- **AND** that text comes after the What Changes text and before "**Acceptance criteria**"
- **AND** the summary does not contain "Use a map."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the approval summary shows the review bar between what changes and the acceptance criteria"`

### Requirement: The approved contract includes the review bar

The system SHALL compute a Spec contract's fingerprint from its delta specs and its review bar, ignoring whitespace. The rest of `design.md` SHALL NOT count. Without a review bar, the fingerprint SHALL be the hash of the delta specs alone, as before. The approved copy SHALL also hold the review bar. So the pr gate, the monitor gate and `amend_contract` treat a review bar edit like a spec edit.

#### Scenario: An edit to the review bar after approval is detected

- **WHEN** the fingerprint is taken of a change with one capability `a` and a `design.md` with a `## Review bar` section and a `## Decisions` section
- **AND** a word in the Decisions section changes, and the line breaks and spaces of the review bar change
- **THEN** the fingerprint stays the same
- **AND** when one word of the review bar changes, the fingerprint differs, and the build gate given the earlier fingerprint fails with a failure that says the contract changed after the design was approved
- **AND** for the same change with no `design.md`, and with a `design.md` that has no `## Review bar` section, the fingerprint is the SHA-256 hex digest of "specs/a/spec.md", a newline, the spec text with each run of whitespace made one space and the ends trimmed, and a newline
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the fingerprint covers the review bar and nothing else in design.md"`

### Requirement: Changed texts carry their old and new text

In the "Changes" outline, the system SHALL give each changed requirement whose text differs, each changed scenario and the "Review bar" group a `change` with the old text as `before` and the new text as `after`. A requirement's note SHALL be the `note` of its `change`. The entry's `markdown` SHALL keep its `diff` block. Other entries SHALL have no `change`.

#### Scenario: Old and new texts beside the diff blocks

- **WHEN** after an approval, the requirement "Wording" gets a new SHALL text, the requirement "Cases" keeps its text but its scenario "Edited" gets a new THEN line and it gets a new scenario "New", the requirement "Reworded" moves from MODIFIED to ADDED with a new SHALL text, and the review bar changes
- **THEN** in the outline of the "Changes" tab, "Wording" has a `change` whose `before` and `after` are its old and new SHALL text, and its `markdown` is still the `diff` block
- **AND** the detail "Edited" has a `change` whose `before` and `after` are the old and the new text of the scenario
- **AND** "Reworded" has a `change` with the note "Moved from MODIFIED to ADDED." and its old and new SHALL text
- **AND** the group "Review bar" has a `change` with the old and the new review bar
- **AND** "Cases" and the detail "New" have no `change` key
- **AND** the message still lists "- Changed requirement: Wording" followed by a `diff` block with the old SHALL line after "-" and the new one after "+"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/design-changes.test.ts "changed texts carry their old and new text beside the diff block"`

### Requirement: Edits outside requirements are listed

The system SHALL compare each capability's text outside its requirements, such as its Purpose paragraph, ignoring whitespace. When it differs, the capability SHALL be listed in the "Changes" outline with that text's `diff` block as its `markdown` and with a `change`. The message, and the changes text of the amendment check, SHALL list it as "- Changed text outside requirements" and the `diff` block. The card SHALL then not say that nothing changed.

#### Scenario: Only the Purpose paragraph changed

- **WHEN** after an approval, only the Purpose paragraph of the capability "greeting" changes from "Greets people." to "Greets people warmly."
- **THEN** the outline of the "Changes" tab has a group "greeting" with no items, a `diff` block with "-Greets people." and "+Greets people warmly." as its `markdown`, and a `change` with these two texts
- **AND** the message has the line "**greeting**", the line "- Changed text outside requirements" and the `diff` block
- **AND** neither the message nor the tab says "No requirement or scenario changed since you approved it."
- **AND** the `gateText` that `amendmentChanges()` returns for the same task has the line "- Changed text outside requirements" right after "**greeting**", followed by the `diff` block
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/design-changes.test.ts "an edit to a capability's text outside requirements is listed"`
