## MODIFIED Requirements

### Requirement: Every scenario has a runnable check

The system SHALL refuse to start building while a scenario of the change has no check command in the change's `tasks.md`, or has more than one, or while `tasks.md` maps a check to a scenario that no delta spec has. Each failure SHALL name the file and line.

#### Scenario: A scenario without a check blocks the gate

- **WHEN** a change has the scenarios "one", "two" and "three" under one requirement, and "one" has a `Verified by` line in its delta spec
- **AND** the change's `tasks.md` maps "two" twice, maps "three" once, maps a scenario "gone" that no delta spec has, and does not map "one"
- **THEN** the gate fails with exactly three failures
- **AND** one names the delta spec file and the line of "one", one names `tasks.md` and the line of the second mapping of "two", and one names `tasks.md`, the line of "gone" and the name "gone"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails on a missing, a duplicate and an orphan scenario check, naming file and line"`

#### Scenario: A complete change passes

- **WHEN** the change validates, its delta specs have no `Verified by` line, and its `tasks.md` maps every scenario to one command
- **THEN** the gate passes with no failures
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design passes when the spec validates and tasks.md maps every scenario once"`

## ADDED Requirements

### Requirement: Scenario checks live in the change's tasks

The system SHALL read each scenario's check command only from the `## Scenario checks` section of the change's `tasks.md`. In that section a `###` heading names the capability, a `####` heading names the requirement, and a list item `- <scenario name>: <command in backticks>` maps one scenario. The approval request SHALL show each scenario with its mapped command, and each scenario's detail in the Specs tab outline SHALL end with a line `- **Check:**` and the command.

#### Scenario: The approval request shows the mapped commands

- **WHEN** a change has the capability `greeting` with the requirement "Greet" and the scenarios "Hello" and "Bye", and the delta spec has the line `- **Verified by:** ` followed by `node --test old` in backticks under "Hello"
- **AND** the change's `tasks.md` has a `## Scenario checks` section that maps "Hello" to `node --test hello` and "Bye" to `node --test bye`
- **THEN** the approval summary lists "Hello" with `node --test hello` and "Bye" with `node --test bye`, and does not contain `node --test old`
- **AND** in the Specs tab outline, the last line of the detail "Hello" is `- **Check:** ` followed by `node --test hello` in backticks, and the last line of the detail "Bye" is the same with `node --test bye`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the approval request shows each scenario with the command tasks.md maps to it"`

### Requirement: Main specs carry no checks

The main specs under `openspec/specs` SHALL contain no `Verified by` line. The plugin SHALL have no command that runs checks from the main specs.

#### Scenario: No check line and no main-spec check command remain

- **WHEN** the repository is searched
- **THEN** no file under `openspec/specs` has a line that starts with `- **Verified by:**`
- **AND** neither `plugins/lifecycle/bin/check-specs.mjs` nor `plugins/lifecycle/test/check-specs.test.ts` exists
- **Verified by:** `test -d openspec/specs && ! grep -rqE '^[[:space:]]*- \*\*Verified by:\*\*' openspec/specs && test ! -e plugins/lifecycle/bin/check-specs.mjs && test ! -e plugins/lifecycle/test/check-specs.test.ts`
