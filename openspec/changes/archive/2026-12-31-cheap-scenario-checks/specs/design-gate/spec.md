## MODIFIED Requirements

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

## ADDED Requirements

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
