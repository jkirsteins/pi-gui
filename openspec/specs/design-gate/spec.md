# design-gate Specification

## Purpose

Defines what a design must satisfy before building starts, so every acceptance criterion can be checked by running a command and the lead can always drive the work to completion.

## Requirements

### Requirement: Every scenario has a runnable check

The system SHALL refuse to start building while a scenario of the change has no check command in the change's `tasks.md`, or has more than one, or while `tasks.md` maps a check to a scenario that no delta spec has. Each failure SHALL name the file and line.

#### Scenario: A scenario without a check blocks the gate

- **WHEN** a change has the scenarios "one", "two" and "three" under one requirement, and "one" has a `Verified by` line in its delta spec
- **AND** the change's `tasks.md` maps "two" twice, maps "three" once, maps a scenario "gone" that no delta spec has, and does not map "one"
- **THEN** the gate fails with exactly three failures
- **AND** one names the delta spec file and the line of "one", one names `tasks.md` and the line of the second mapping of "two", and one names `tasks.md`, the line of "gone" and the name "gone"

#### Scenario: A complete change passes

- **WHEN** the change validates, its delta specs have no `Verified by` line, and its `tasks.md` maps every scenario to one command with a duration
- **THEN** the gate passes with no failures

### Requirement: The change must validate

The system SHALL refuse to start building when `openspec validate <change> --strict` fails, or when the change does not exist. It SHALL also refuse a change that has no scenarios, unless the change is marked as having no specs and its proposal says why. The mark is OpenSpec's `skip_specs: true`. The reason is the text under the `## No specs` heading of `proposal.md`.

#### Scenario: Validation failure is reported

- **WHEN** OpenSpec's strict validation fails
- **THEN** the gate fails and repeats OpenSpec's message

#### Scenario: Missing or empty change

- **WHEN** the change folder does not exist, or it has no scenarios and is not marked as having no specs
- **THEN** the gate fails

#### Scenario: A change without specs that says why

- **WHEN** a change is marked as having no specs and its proposal gives the reason
- **THEN** the gate passes without any scenario

#### Scenario: A change without specs that does not say why

- **WHEN** a change is marked as having no specs and its proposal gives no reason
- **THEN** the gate fails and asks for the reason in `proposal.md`

### Requirement: Independent checklist check

The system SHALL put the design to a fresh model with a fixed checklist, and SHALL treat anything other than a clear passing verdict as a failure.

#### Scenario: The checklist asks whether checks can fail and need no human

- **WHEN** the design checklist is built
- **THEN** it asks whether each check could fail and whether it runs without a human

#### Scenario: An unclear reply fails

- **WHEN** the model's reply is not a verdict
- **THEN** the gate fails with one failure

#### Scenario: Pass with listed failures does not pass

- **WHEN** the verdict says pass but lists a failure
- **THEN** the gate fails

#### Scenario: A failed model call fails the gate

- **WHEN** the model call throws
- **THEN** the gate fails and reports the error

### Requirement: The approval request shows the design

The system SHALL show, in the request to approve a design, what the change says it changes and every scenario with the command that proves it, and SHALL keep the request readable when the proposal is long or missing.

#### Scenario: Proposal and scenarios

- **WHEN** a change has a proposal with a "What Changes" section and two scenarios
- **THEN** the request shows that section, both scenarios under their requirement with their commands, the scenario count and the change's path, and leaves out the other proposal sections

#### Scenario: Missing or long proposal

- **WHEN** a change has no proposal, or its "What Changes" section is very long
- **THEN** the scenarios are still listed, and a long section is cut with a pointer to the proposal

#### Scenario: Markdown that could break the request

- **WHEN** the long section is cut inside a code block, or a scenario's command contains a backtick
- **THEN** the code block is closed so the scenarios after it render normally, and the command is still shown as code

### Requirement: The approval request carries the change as tabs

The system SHALL attach to the request to approve a design one tab per part of the change, in this order: Proposal (proposal.md in full), Specs (every capability's spec under a heading naming the capability, labelled with the scenario count) and Design (design.md in full). A part the change does not have, or whose file is blank, SHALL get no tab.

#### Scenario: Proposal, specs and design

- **WHEN** a change has a proposal, two capabilities with three scenarios in total, and a design
- **THEN** the tabs are "Proposal", "Specs (3 scenarios)" and "Design" in that order, the Proposal and Design tabs hold those files uncut, and the Specs tab holds both capabilities' specs, each under a heading with its capability name

#### Scenario: Moving to build asks with the tabs

- **WHEN** the lead moves a task from design to build and the script gate and the independent check pass
- **THEN** the approval request carries the summary as its message and the change's tabs in its options, and confirming it moves the task to build

#### Scenario: Change without a design

- **WHEN** a change has a proposal and one capability with one scenario, and no design.md
- **THEN** the tabs are "Proposal" and "Specs (1 scenario)", and there is no Design tab

#### Scenario: Change without a proposal

- **WHEN** a change has one capability with two scenarios and a design, and no proposal.md
- **THEN** the tabs are "Specs (2 scenarios)" and "Design", so the request opens on the specs

#### Scenario: Blank files

- **WHEN** a change's proposal.md is empty and its design.md holds only whitespace
- **THEN** neither gets a tab, and the only tab is the specs

#### Scenario: Very long proposal

- **WHEN** the proposal is longer than the summary's cut-off
- **THEN** the Proposal tab holds the whole file, and the summary message is still cut with a pointer to the proposal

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

### Requirement: A change above the size threshold needs a size note

The size threshold is the constant `SIZE_NOTE_THRESHOLD` in `plugins/lifecycle/src/gates.ts`, now 12. The system SHALL refuse to start building when the change has more scenarios than the threshold and its `design.md` has no `## Size` section. The failure SHALL give the scenario count and ask for a `## Size` section that justifies one change or proposes epic slices. With the section, or at or below the threshold, this check SHALL pass.

#### Scenario: Above the threshold without a size note fails

- **WHEN** a valid change has `SIZE_NOTE_THRESHOLD` + 1 scenarios, each with a check, and a `design.md` with a review bar and no `## Size` section
- **THEN** the gate fails with one failure that gives that count, names the threshold, and asks for a `## Size` section in `design.md`

#### Scenario: A size note, or a change at the threshold, passes

- **WHEN** a valid change has `SIZE_NOTE_THRESHOLD` + 1 scenarios and a `design.md` with a review bar and a `## Size` section, or has `SIZE_NOTE_THRESHOLD` scenarios and a `design.md` with a review bar and no `## Size` section
- **THEN** the gate passes

### Requirement: The checklist checks for redundant and unneeded scope

The design checklist SHALL include an item that fails when two scenarios prove the same behaviour, and an item that fails when a requirement or scenario does not serve the why the proposal states, such as one added for later, for a hypothetical need, or as an extension point.

#### Scenario: The checklist asks about redundant scenarios and scope beyond the why

- **WHEN** the design checklist is built
- **THEN** it contains the item "No two scenarios prove the same behaviour. A scenario whose WHEN and THEN only repeat another scenario's behaviour with different input fails this item."
- **AND** it contains the item "Every requirement serves the why the proposal states. A requirement or scenario added for later, for a hypothetical need, or as an extension point fails this item."

### Requirement: Reopening an approved spec needs a reason

When the lead moves a task back to discuss or design while the task holds the fingerprint of an approved spec, the system SHALL refuse the move unless `set_stage` carries a non-empty `reason`. The system SHALL keep that reason in the task state as `reworkReason` until the user approves a design again. A task without an approved spec SHALL still move back without a reason.

#### Scenario: Going back to design after approval

- **WHEN** the user approved a task's design, the task is in build, and the lead calls `set_stage` with stage "design" and no reason, then calls it again with the reason "Review found a missing case"
- **THEN** the first call is refused, its reply asks for a reason, and the task stays in build with its approved fingerprint
- **AND** a call with stage "discuss" and no reason, made while the task is in build, is refused the same way
- **AND** the second call moves the task to design, the task state has `reworkReason` "Review found a missing case" and no approved fingerprint, and the copy of the approved specs is still on disk
- **AND** a moment later, a call with stage "design" and no reason, made while the task is already in design, is accepted

### Requirement: Each approval keeps a copy of the approved specs

On each approval, the system SHALL save the change's specs to an approved copy in the lifecycle's task folder, replacing any earlier copy. The copy SHALL hold, as plain files, the texts of the spec files that the request showed; the design check, the request and the copy SHALL use one reading of the change. When a spec file changed after that reading, or the copy or the task state cannot be saved, the system SHALL keep the task in its stage, keep the earlier copy whole, and say why.

#### Scenario: A second approval replaces the copy

- **WHEN** the user approves a design with the capabilities "greeting" and "farewell", the lead goes back to design with a reason, the designer deletes "farewell" and edits "greeting", and the user approves again
- **THEN** after the first approval the approved copy holds both spec files with the same text as the change
- **AND** after the second approval it holds only the edited "greeting" spec, with the same text as the change, and no "farewell" folder

#### Scenario: The copy holds the text the card showed

- **WHEN** a capability's spec.md is a symbolic link and the user approves, and later the lead reopens the task, a capability with only REMOVED entries is added, and its reason is edited while the approval card is open
- **THEN** after the first approval the card's Specs tab shows the linked text, and the copy is a plain file with that text, and stays so after the link's target is edited
- **AND** the second call is refused with "The specs changed while the design was being approved", the task stays in design with its reason, and the copy is unchanged
- **AND** when a spec is edited during the design check and put back while the card is open, the card shows the text from before the edit, the task moves to build, and the copy holds that text

#### Scenario: A failed save changes nothing

- **WHEN** the user approves a reopened design, and either the new copy cannot be written, or an old copy left behind cannot be deleted, or the task state cannot be written
- **THEN** the reply says "The approved copy of the specs could not be saved" or "The task state could not be written", the task stays in design with its reason, and the copy from the earlier approval is still there with all its files

#### Scenario: A locked file in the earlier copy does not block approval

- **WHEN** a folder in the approved copy cannot be deleted, and the user approves a reopened design
- **THEN** the task moves to build and the copy holds the new texts

### Requirement: A re-approval request shows why and what changed

When a copy of approved specs exists for the task's change, the system SHALL title the approval request "Approve design: <task> (changed since approval)". The message SHALL start with the stored reason and the list of changes, before the usual summary. A first tab "Changes" SHALL carry the same, followed by the usual tabs. Approving SHALL clear the stored reason.

#### Scenario: Re-approval after a reopen

- **WHEN** the user approved a design, the lead went back to design with the reason "Review found a missing case", the designer added a scenario, and the lead calls `set_stage` with stage "build"
- **THEN** the card's title is "Approve design: <task> (changed since approval)"
- **AND** its message starts with "**Why it changes**", then the reason, then "**What changed since you approved it**" and an entry for the added scenario, and ends with the usual summary of the change
- **AND** its first tab is "Changes", whose outline's first group is "Why it changes" with the reason as its text, and its other tabs equal the usual tabs of the change
- **AND** after the user confirms, the task is in build and its state has no `reworkReason`

### Requirement: Changes are marked per requirement and scenario

The system SHALL compare the approved copy with the current specs, matching requirements and scenarios by name and ignoring whitespace. It SHALL mark each new, gone or different one "Added", "Removed" or "Changed", with the matching tone, and show a changed text as a `diff` block. A requirement's delta section (ADDED, MODIFIED or REMOVED) SHALL count as part of it. It SHALL leave out unchanged ones, and say so plainly when nothing changed.

#### Scenario: Added, removed and changed requirements and scenarios

- **WHEN** the approved copy and the current specs differ like this: one requirement is new, one is gone, one has a new SHALL text, one keeps its text but has one new, one gone and one edited scenario, one differs only in line breaks and spaces, and one is the same
- **THEN** the outline's items are the new requirement marked "Added", the edited requirements marked "Changed", and the gone requirement marked "Removed", each with the matching tone
- **AND** the requirement with a new SHALL text has a `diff` block with the old line starting with "-" and the new line starting with "+"
- **AND** the requirement with edited scenarios has exactly three details: the new scenario marked "Added", the edited one marked "Changed" with a `diff` block, and the gone one marked "Removed"
- **AND** neither the requirement that differs only in whitespace nor the same requirement appears in the outline or in the markdown
- **AND** the markdown lists the same entries as lines such as "- Added requirement: <name>" and " - Changed scenario: <name>"

#### Scenario: A requirement's delta section counts

- **WHEN** the approved copy and the current specs differ like this: "Moved" sits under ADDED in the copy and under MODIFIED now, with the same text and scenarios; "Reworded" sits under MODIFIED in the copy and under ADDED now, with a new SHALL text; "Dropped" is new and sits under REMOVED; "Kept" sat under REMOVED in the copy and is gone now
- **THEN** "Moved" is marked "Changed" with the tone `changed`, its text is exactly "Moved from ADDED to MODIFIED.", and it has no details
- **AND** "Reworded" is marked "Changed", and its text is "Moved from MODIFIED to ADDED.", a blank line and a `diff` block
- **AND** "Dropped" is marked "Removed" with the tone `removed`, and its text starts with "New under REMOVED: this change now deletes it."
- **AND** "Kept" is marked "Changed" with the tone `changed`, its text is exactly "No longer under REMOVED: this change no longer deletes it.", and it has no details
- **AND** the markdown has each of these notes as an indented line under its requirement's line, for example "- Removed requirement: Dropped" followed by " New under REMOVED: this change now deletes it."
- **AND** in a second capability, "Wave" moved from ADDED to a section headed `## Removed Requirements` is marked "Changed" with "Moved from ADDED to REMOVED.", and a new bulleted removal line ``- `### Requirement: Legacy` `` is marked "Removed" with "New under REMOVED: this change now deletes it."

#### Scenario: Nothing changed in the requirements

- **WHEN** the approved copy and the current specs have the same requirements and scenarios, and the reason is "Only the design changed"
- **THEN** the "Changes" tab's markdown and the start of the message say "No requirement or scenario changed since you approved it."
- **AND** the tab's outline has exactly two groups and no items: "Why it changes" with the reason, and "What changed" with that sentence

### Requirement: A Spec change needs a review bar

The review bar is the text under the `## Review bar` heading of `design.md`, up to the next `## ` heading, matched in any letter case. The system SHALL refuse to start building a Spec task when the review bar is missing or blank. The failure SHALL name `design.md` and `## Review bar`. The script gate of `amend_contract` SHALL NOT need a review bar, so older tasks can still amend.

#### Scenario: A missing or blank review bar blocks the gate

- **WHEN** the design gate runs three times for a valid change whose scenarios all have checks: with no `design.md`; with a `design.md` that has a `## Decisions` section and no `## Review bar` section; and with a `design.md` whose `## Review bar` heading is followed directly by a `## Decisions` heading
- **THEN** each run fails with one failure, and that failure names `design.md` and `## Review bar`
- **AND** when the `design.md` has a `## review bar ` heading (lower case, with a trailing space) followed by the line "Logic only.", the gate passes
- **AND** the script gate in the form that `amend_contract` runs passes for the change with no `design.md`

### Requirement: The approval request shows the review bar

The system SHALL show the change's review bar, whole, in the request to approve a design. It SHALL come under the heading "Review bar", after the "What changes" section and before the acceptance criteria.

#### Scenario: The summary shows the review bar

- **WHEN** a change has a proposal with a "What Changes" section, one scenario, and a `design.md` whose `## Review bar` section holds "Logic and state only. Rendering is not verified." and is followed by a `## Decisions` section holding "Use a map."
- **THEN** the approval summary contains "**Review bar**" followed by "Logic and state only. Rendering is not verified."
- **AND** that text comes after the What Changes text and before "**Acceptance criteria**"
- **AND** the summary does not contain "Use a map."

### Requirement: The approved contract includes the review bar

The system SHALL compute a Spec contract's fingerprint from its delta specs and its review bar, ignoring whitespace. The rest of `design.md` SHALL NOT count. Without a review bar, the fingerprint SHALL be the hash of the delta specs alone, as before. The approved copy SHALL also hold the review bar. So the pr gate, the monitor gate and `amend_contract` treat a review bar edit like a spec edit.

#### Scenario: An edit to the review bar after approval is detected

- **WHEN** the fingerprint is taken of a change with one capability `a` and a `design.md` with a `## Review bar` section and a `## Decisions` section
- **AND** a word in the Decisions section changes, and the line breaks and spaces of the review bar change
- **THEN** the fingerprint stays the same
- **AND** when one word of the review bar changes, the fingerprint differs, and the build gate given the earlier fingerprint fails with a failure that says the contract changed after the design was approved
- **AND** for the same change with no `design.md`, and with a `design.md` that has no `## Review bar` section, the fingerprint is the SHA-256 hex digest of "specs/a/spec.md", a newline, the spec text with each run of whitespace made one space and the ends trimmed, and a newline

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

### Requirement: Edits outside requirements are listed

The system SHALL compare each capability's text outside its requirements, such as its Purpose paragraph, ignoring whitespace. When it differs, the capability SHALL be listed in the "Changes" outline with that text's `diff` block as its `markdown` and with a `change`. The message, and the changes text of the amendment check, SHALL list it as "- Changed text outside requirements" and the `diff` block. The card SHALL then not say that nothing changed.

#### Scenario: Only the Purpose paragraph changed

- **WHEN** after an approval, only the Purpose paragraph of the capability "greeting" changes from "Greets people." to "Greets people warmly."
- **THEN** the outline of the "Changes" tab has a group "greeting" with no items, a `diff` block with "-Greets people." and "+Greets people warmly." as its `markdown`, and a `change` with these two texts
- **AND** the message has the line "**greeting**", the line "- Changed text outside requirements" and the `diff` block
- **AND** neither the message nor the tab says "No requirement or scenario changed since you approved it."
- **AND** the `gateText` that `amendmentChanges()` returns for the same task has the line "- Changed text outside requirements" right after "**greeting**", followed by the `diff` block

### Requirement: Scenario checks live in the change's tasks

The system SHALL read each scenario's check command only from the `## Scenario checks` section of the change's `tasks.md`. In that section a `###` heading names the capability, a `####` heading names the requirement, and a list item `- <scenario name>: <command in backticks>` maps one scenario. The approval request SHALL show each scenario with its mapped command, and each scenario's detail in the Specs tab outline SHALL end with a line `- **Check:**` and the command.

#### Scenario: The approval request shows the mapped commands

- **WHEN** a change has the capability `greeting` with the requirement "Greet" and the scenarios "Hello" and "Bye", and the delta spec has the line `- **Verified by:** ` followed by `node --test old` in backticks under "Hello"
- **AND** the change's `tasks.md` has a `## Scenario checks` section that maps "Hello" to `node --test hello` and "Bye" to `node --test bye`
- **THEN** the approval summary lists "Hello" with `node --test hello` and "Bye" with `node --test bye`, and does not contain `node --test old`
- **AND** in the Specs tab outline, the last line of the detail "Hello" is `- **Check:** ` followed by `node --test hello` in backticks, and the last line of the detail "Bye" is the same with `node --test bye`

### Requirement: Main specs carry no checks

The main specs under `openspec/specs` SHALL contain no `Verified by` line. The plugin SHALL have no command that runs checks from the main specs.

#### Scenario: No check line and no main-spec check command remain

- **WHEN** the repository is searched
- **THEN** no file under `openspec/specs` has a line that starts with `- **Verified by:**`
- **AND** neither `plugins/lifecycle/bin/check-specs.mjs` nor `plugins/lifecycle/test/check-specs.test.ts` exists

### Requirement: The design check rejects scenarios that read as tests

The independent design check SHALL fail a new or reworded scenario that reads as a test description, and a regression scenario that stands in for an amended rule. The failure SHALL name the scenario and the reason. Exact product or protocol values, important edge cases and scenarios that the main specs already hold unchanged SHALL NOT fail for this.

#### Scenario: The check asks about test descriptions

- **WHEN** the independent design check runs
- **THEN** it asks about arbitrary fixture values, listed input variants, assertions on internal calls or code structure, and unrelated cases joined with AND
- **AND** it asks whether a regression scenario stands in for an amended rule
- **AND** it says that exact product or protocol values and important edge cases pass

#### Scenario: A change carries old scenarios along

- **WHEN** a change repeats an unchanged scenario from the main specs next to new and reworded ones
- **THEN** the check is told to judge the new and the reworded scenarios
- **AND** the unchanged scenario is not among them

### Requirement: Every scenario check states how long it takes

A check line in the `## Scenario checks` section of `tasks.md` MAY be followed by a cost line, indented, in brackets: `(about <number> <unit>)` or `(about <number> <unit>, expensive: <why>)`, where the unit is `s`, `min` or `h`. The check line itself SHALL not change. The design gate SHALL refuse to start building while a mapped scenario has no valid duration. Each failure SHALL name the `tasks.md` line and the expected format.

#### Scenario: A check without a duration blocks the gate

- **WHEN** a valid change maps four scenarios in `tasks.md`: the cost lines under them are `(about 3 s)`, `(about 2 min, expensive: runs a device matrix)` and `(quickly)`, and the fourth has no cost line
- **THEN** the gate fails with exactly two failures, one for the check with "quickly" and one for the check with no cost line
- **AND** each failure names `tasks.md`, the line number of that check line and the format `(about <number> s|min|h)`
- **AND** no failure says that a scenario has no check

### Requirement: An amendment does not need durations

The script gate of `amend_contract` SHALL NOT need a duration on any check, so tasks approved before durations existed can still amend.

#### Scenario: An amendment with a check without a duration

- **WHEN** a task is in review with an approved contract, and the designer adds a scenario whose check in `tasks.md` has no cost line
- **THEN** `amend_contract` passes its script gate, runs that scenario's check and asks the user with the changes

### Requirement: The approval request shows the checks total

A distinct check is one distinct command. Its duration is the largest duration among the scenarios that share the command. The request to approve a design SHALL always show the line "**Checks:** <n> checks, <total> for one pass." with the sum of the durations of the distinct checks. A duration under 60 seconds SHALL read "under a minute". Any other SHALL read "about <m> minutes", rounded to the nearest minute ("about 1 minute" for one). The plugin SHALL measure nothing.

#### Scenario: Every card shows the total, and cheap checks get no expensive section

- **WHEN** a change has four scenarios: two share the command `node a.mjs` with the cost lines `(about 20 s)` and `(about 80 s)`, one has the command `xcodebuild test -scheme App` with `(about 2 min)`, and one has the command `node b.mjs` with `(about 1 h)`, no cost line says expensive, and the project lists no expensive checks
- **THEN** the approval summary contains "**Checks:** 3 checks, about 63 minutes for one pass."
- **AND** the summary does not contain "Expensive checks"

### Requirement: The approval request lists expensive checks first

A check is expensive when its cost line says `expensive: <why>`, or when its command contains a text from `expensiveChecks` in the project's `openspec/lifecycle.json`. The approval request SHALL then start with an "**Expensive checks**" section. The section SHALL list each such check with its duration, why and command, and say that confirming also approves them. The Checks line SHALL then count them.

#### Scenario: The card lists the project's and the designer's expensive checks first

- **WHEN** the repository's `openspec/lifecycle.json` is `{"base": "main", "expensiveChecks": ["run-ui-suite"]}`, and the change maps three scenarios: "Full UI" to `pnpm run-ui-suite` with the cost line `(about 8 min)`, "Pixels" to `node c.mjs` with `(about 5 s, expensive: compares screenshots pixel by pixel)`, and "Cheap" to `node d.mjs` with `(about 2 s)`
- **AND** the lead moves the task from design to build and the script gate and the independent check pass
- **THEN** the approval card's message starts with "**Expensive checks**"
- **AND** that section lists "Full UI" with "about 8 minutes", "The project lists checks that contain `run-ui-suite` as expensive." and `pnpm run-ui-suite`, and lists "Pixels" with "under a minute", "compares screenshots pixel by pixel" and `node c.mjs`
- **AND** that section does not list "Cheap", and it ends with "Confirming also approves these expensive checks. To reject only them, type what should change instead of confirming."
- **AND** the message then contains "**Checks:** 3 checks, about 8 minutes for one pass, 2 of them expensive." before "**Acceptance criteria**"

### Requirement: The approval card carries the checks as a tab

The desktop card shows only the tabs, so the request to approve a design SHALL also carry a "Checks" tab. Its markdown SHALL be the expensive checks section, when there is one, and the Checks line, exactly as in the message. Its label SHALL be "Checks", or "Checks (<k> expensive)" when <k> checks are expensive. It SHALL be the first tab on a first approval, and the tab right after "Changes" on a re-approval.

#### Scenario: The Checks tab on a first approval and on a re-approval

- **WHEN** the repository's `openspec/lifecycle.json` lists `run-ui-suite` under `expensiveChecks`, a change maps a scenario to `pnpm run-ui-suite` with the cost line `(about 8 min)`, and the lead moves the task from design to build
- **THEN** the card's first tab is "Checks (1 expensive)", and its markdown is the text of the message before "**What changes**", trimmed
- **AND** after the user approves, the lead goes back to design with a reason, the designer adds a scenario, and the lead moves the task to build again
- **THEN** the second card's tabs are "Changes", then "Checks (1 expensive)", then the change's other tabs
- **AND** the markdown of the second card's "Checks (1 expensive)" tab starts with "**Expensive checks**", contains "The project lists checks that contain `run-ui-suite` as expensive." and contains "**Checks:** 3 checks, about 8 minutes for one pass, 1 of them expensive."
- **AND** the second card's message contains "The project lists checks that contain `run-ui-suite` as expensive."

### Requirement: The checklist asks that expensive checks are marked

The design checklist SHALL include an item that fails when a check runs a device or appearance matrix, compares pixels or screenshots, or runs a full UI suite, and its cost line in `tasks.md` does not say `expensive:`.

#### Scenario: The checklist asks about unmarked expensive checks

- **WHEN** the design checklist is built
- **THEN** it contains the item "Every check that runs a device or appearance matrix, compares pixels or screenshots, or runs a full UI suite says `expensive: <why>` in its cost line in the `## Scenario checks` section of tasks.md."

### Requirement: The plugin knows no project's checks

The code that finds expensive checks and the designer's instructions SHALL name no project, platform or test suite. Only the `expensive:` marks of a design's cost lines and the project's `expensiveChecks` list SHALL make a check expensive.

#### Scenario: The cost code and the designer prompt name no project or suite

- **WHEN** `plugins/lifecycle/src/check-cost.ts` and `plugins/lifecycle/prompts/designer.md` are read
- **THEN** neither matches, ignoring case, any of the words "pi-gui", "iOS", "iPhone", "Xcode", "xcodebuild", "simctl", "Playwright" or "Electron"

### Requirement: The approval request says that a change has no specs

For a change marked as having no specs, the request to approve the design SHALL say that the change has no specs and no checks, and SHALL show the reason. It SHALL show no acceptance criteria.

#### Scenario: Approving a change without specs

- **WHEN** the user is asked to approve a change that is marked as having no specs
- **THEN** the request says that the change has no specs and shows the reason from the proposal
- **AND** it lists no acceptance criteria

### Requirement: The design check keeps specs to product behaviour

One-off work is work that is done once and changes no product behaviour, such as a release or a documentation edit. The independent design check SHALL refuse one-off work that is written as a requirement or a scenario. It SHALL refuse a change to product behaviour that no scenario covers, also in a change marked as having no specs. It SHALL NOT ask for a scenario for one-off work.

#### Scenario: One-off work written as a scenario

- **WHEN** the independent design check runs
- **THEN** it asks whether a new or reworded scenario, or its requirement, describes one-off work instead of lasting product behaviour

#### Scenario: A behaviour change without a scenario

- **WHEN** the independent design check runs
- **THEN** it asks whether a scenario covers every change to product behaviour, and says that a reason for having no specs does not excuse one
- **AND** it says that one-off work needs no scenario
