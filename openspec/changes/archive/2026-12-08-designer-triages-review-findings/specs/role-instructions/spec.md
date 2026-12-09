## ADDED Requirements

### Requirement: The lead routes review findings through the designer

The lead's Review instructions SHALL send every BLOCKING finding to the existing designer thread first, never straight to the implementer. The lead SHALL point the implementer at the designer's fix plan and add no design choices. Refuted findings SHALL go to the reviewer's second pass. A finding the reviewer keeps SHALL go to the user, and the lead SHALL NOT decide it. There SHALL be at most 2 fix rounds, each through the designer.

#### Scenario: Findings go to the designer and the implementer gets its plan

- **WHEN** the Review section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says blocking findings go to the designer first, never straight to the implementer
- **AND** it says to send every BLOCKING line word for word, with the fix round number, to the existing designer thread with `send_message_to_thread`
- **AND** it says to send the implementer the accepted findings, point it at the `Review fix round <N>` section, add no design choices, and skip the implementer when the designer accepted no finding
- **AND** it says at most 2 fix rounds, each round goes through the designer, and the bar is never lowered
- **AND** the file no longer contains "Blocking findings go to the implementer"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead sends blocking findings through the designer and points the implementer at its plan"`

#### Scenario: Refuted findings go to the reviewer and kept ones to the user

- **WHEN** the Review section of the lead's instructions is read
- **THEN** it says to give the reviewer's second pass the designer's reasons for every refuted finding, and the reviewer withdraws or keeps each one
- **AND** it says a finding the reviewer keeps goes to the user with the finding, the designer's reasons and the reviewer's answer, and the lead does not decide it
- **AND** it says a finding the user wants fixed goes to the designer, and the user's words about a closed finding go to the reviewer
- **AND** it says "Never drop a finding silently"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead sends refuted findings to the reviewer and kept ones to the user"`

### Requirement: The designer triages review findings

The designer's instructions SHALL have a section "Review findings". It SHALL tell the designer to check each finding against the code and to refute only with evidence. For each accepted finding, the designer SHALL look for a simpler design and write a decision-complete fix plan. The plans SHALL go in a `## Review fix round <N>` section of the change's `tasks.md`, or of the plan file in a Plan task. The designer SHALL report each finding to the lead.

#### Scenario: The designer checks each finding and writes a decision-complete plan

- **WHEN** the "Review findings" section of `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it says to treat each finding as a claim to check, to reproduce it when it can, not to agree without checking, and not to dismiss a finding it has not checked
- **AND** it says to refute a finding only with evidence, such as the command it ran and its result
- **AND** it says to look first for a simpler design that removes the problem, and to check that a fix is needed at all
- **AND** it says to write a decision-complete fix plan for an engineer who has never seen the code, naming the files and functions, the names and signatures, and the test that proves the fix, with no choice left open
- **AND** one line says to write the plans in `## Review fix round <N>` at the end of the change's `tasks.md`, and in a Plan task at the end of the plan file, and not to change earlier sections
- **AND** one line says to report to the lead with `send_message_to_thread` each finding as accepted or refuted, and the section to point the implementer at
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer checks each review finding and writes a decision-complete fix plan"`

### Requirement: A review fix that changes a scenario goes back through design

The designer's instructions SHALL tell it to report a fix that changes a scenario, not to edit the specs. The lead's Review instructions SHALL then take the task back to design, get the changed contract approved, and run the PR and review gates again, in the same fix round.

#### Scenario: Back through design in both prompts

- **WHEN** the Review section of the lead's instructions and the "Review findings" section of the designer's instructions are read
- **THEN** one line of the lead's section covers a fix that changes what a scenario says, and in that line `stage: "design"` comes before `stage: "build"`, which comes before `stage: "pr"`, which comes before `stage: "review"`, and the line says it stays the same fix round
- **AND** one line of the designer's section says that if a fix changes what a scenario says, the designer does not edit the specs, reports the scenario and its new wording, and the lead takes the task back to design
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a review fix that changes a scenario goes back through design"`

### Requirement: The reviewer withdraws or keeps a refuted finding

The reviewer's second-pass instructions SHALL tell it to check the designer's reasons for each refuted finding against the code. It SHALL withdraw the finding only when the reasons show it was wrong, and keep it otherwise. It SHALL record a user's decision to close a kept finding.

#### Scenario: The reviewer's second pass on refuted findings

- **WHEN** the part of `plugins/lifecycle/prompts/reviewer.md` from "Second pass" onwards is read
- **THEN** it says that for a finding the designer refuted, the reviewer checks the designer's reasons against the code
- **AND** it says to withdraw with `[x]` and ` -- Withdrawn: `, or to keep with `[ ]` and ` -- Kept: `
- **AND** it says to withdraw only when the reasons show the finding was wrong, never to finish sooner
- **AND** it says that when the lead passes on the user's decision to close a kept finding, the reviewer marks it `[x]` with ` -- Closed by the user: `
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer withdraws or keeps a refuted finding in its second pass"`

### Requirement: The implementer follows the designer's review fix plan

The implementer's instructions SHALL tell it to make review fixes by the designer's plan, one finding at a time with its test first. It SHALL choose no other approach, and SHALL report to the lead when the plan does not work.

#### Scenario: Implementer review fix instructions

- **WHEN** `plugins/lifecycle/prompts/implementer.md` is read
- **THEN** one line says review fixes follow the designer's plan in the `Review fix round <N>` section the brief names, one finding at a time with its test first
- **AND** the same line says not to choose another approach, to report to the lead when the plan does not work, and to commit `tasks.md` with the fix in a Spec task
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the implementer follows the designer's review fix plan"`

### Requirement: The designer writes a minimum contract in simplified technical English

The designer's instructions SHALL tell it to write the minimum viable contract: the fewest requirements and scenarios that cover the change, and one test per behaviour. They SHALL tell it to write everything it produces in simplified technical English. This covers the proposal, the design, the tasks, the specs and their scenarios, and in a Plan task the plan file.

#### Scenario: The writing rules in the designer's instructions

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** one line says to write the minimum viable contract with the fewest requirements and scenarios, one scenario per behaviour and not one per sentence of a prompt
- **AND** the same line says to merge scenarios that check the same behaviour, to add no scenario for behaviour that is already covered or for a guard nobody asked for, and to give each behaviour one test, not a unit test plus a thread-level test of the same rule
- **AND** another line says to write everything in simplified technical English, names the proposal, the design, the tasks, the specs, the scenarios and the plan file, and asks for short sentences, common words, one idea per sentence and the active voice
- **AND** that line says never to use em dashes and to use only characters you can type on a standard keyboard, and the file contains no em dash character
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer writes a minimum viable contract in simplified technical English"`
