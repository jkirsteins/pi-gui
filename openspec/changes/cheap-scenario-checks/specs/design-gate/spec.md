## MODIFIED Requirements

### Requirement: Every scenario has a runnable check

The system SHALL refuse to start building while any scenario of the change lacks a "Verified by" command, and SHALL name the file and line of each such scenario.

#### Scenario: A scenario without a check blocks the gate

- **WHEN** one of two scenarios has no "Verified by" line
- **THEN** the gate fails with one failure that names that scenario's file and line
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails with one line per scenario that has no check, naming file and line"`
- **Takes:** about 1 s

#### Scenario: A complete change passes

- **WHEN** the change validates and every scenario has a check and a valid Takes line
- **THEN** the gate passes with no failures
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design passes when the spec validates and every scenario has a check"`
- **Takes:** about 1 s

## ADDED Requirements

### Requirement: Every scenario states how long its check takes

The system SHALL refuse to start building while any scenario lacks a valid line `- **Takes:** about <number> <unit>`, where the unit is `s`, `min` or `h`. Each failure SHALL name the scenario's file and line and the expected format. The script gate of `amend_contract` SHALL NOT need the Takes line, so tasks approved before this rule can still amend.

#### Scenario: A scenario without a duration blocks the gate

- **WHEN** a valid change has five scenarios, each with a check: one with `- **Takes:** about 3 s`, one with `- **Takes:** about 2 min`, one with `- **Takes:** quickly`, one with no Takes line, and one whose only Takes line `- **Takes:** about 4 s` sits inside a fenced code block
- **THEN** the gate fails with exactly three failures, one each for the scenario with "quickly", the scenario with no Takes line and the scenario with the fenced Takes line
- **AND** each failure names that scenario's file and line and the format `- **Takes:** about <number> s|min|h`
- **AND** the script gate in the form that `amend_contract` runs passes for the same change
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails for each scenario without a valid Takes line, and the amend gate does not need it"`
- **Takes:** about 1 s

### Requirement: The approval request shows the checks total

A distinct check is one distinct "Verified by" command. Its duration is the largest Takes duration among the scenarios that share the command. The request to approve a design SHALL always show the line "**Checks:** <n> checks, <total> for one pass." with the sum of the durations of the distinct checks. A duration under 60 seconds SHALL read "under a minute". Any other SHALL read "about <m> minutes", rounded to the nearest minute ("about 1 minute" for one).

#### Scenario: Every card shows the total, and cheap checks get no expensive section

- **WHEN** a change has three scenarios: two share the command `node a.mjs` with `- **Takes:** about 20 s` and `- **Takes:** about 80 s`, and one has the command `xcodebuild test -scheme App` with `- **Takes:** about 2 min`, none has an Expensive line, and the project lists no expensive checks
- **THEN** the approval summary contains "**Checks:** 2 checks, about 3 minutes for one pass."
- **AND** the summary does not contain "Expensive checks"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the approval summary shows the checks total and no expensive section when no check is expensive"`
- **Takes:** about 1 s

### Requirement: The approval request lists expensive checks first

A check is expensive when a scenario marks it with `- **Expensive:** <why>`, or when its command contains a text from `expensiveChecks` in the project's `openspec/lifecycle.json`. The approval request SHALL then start with an "**Expensive checks**" section. The section SHALL list each such check with its duration, why and command, and say that confirming also approves them. The Checks line SHALL then count them.

#### Scenario: The card lists the project's and the designer's expensive checks first

- **WHEN** the repository's `openspec/lifecycle.json` is `{"base": "main", "expensiveChecks": ["run-ui-suite"]}`, and the change has three scenarios: "Full UI" with the command `pnpm run-ui-suite` and `- **Takes:** about 8 min` and no Expensive line, "Pixels" with the command `node c.mjs`, `- **Takes:** about 5 s` and `- **Expensive:** compares screenshots pixel by pixel`, and "Cheap" with the command `node d.mjs` and `- **Takes:** about 2 s`
- **AND** the lead moves the task from design to build and the script gate and the independent check pass
- **THEN** the approval card's message starts with "**Expensive checks**"
- **AND** that section lists "Full UI" with "about 8 minutes", "The project lists checks that contain `run-ui-suite` as expensive." and `pnpm run-ui-suite`, and lists "Pixels" with "under a minute", "compares screenshots pixel by pixel" and `node c.mjs`
- **AND** that section does not list "Cheap", and it ends with "Confirming also approves these expensive checks. To reject only them, type what should change instead of confirming."
- **AND** the message then contains "**Checks:** 3 checks, about 8 minutes for one pass, 2 of them expensive." before "**Acceptance criteria**"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-approval.test.ts "the approval card lists the project's and the designer's expensive checks first"`
- **Takes:** about 2 s

### Requirement: The approval card carries the checks as a tab

The desktop card shows only the tabs, so the request to approve a design SHALL also carry a "Checks" tab. Its markdown SHALL be the expensive checks section, when there is one, and the Checks line, exactly as in the message. Its label SHALL be "Checks", or "Checks (<k> expensive)" when <k> checks are expensive. It SHALL be the first tab on a first approval, and the tab right after "Changes" on a re-approval.

#### Scenario: The Checks tab on a first approval and on a re-approval

- **WHEN** the repository's `openspec/lifecycle.json` lists `run-ui-suite` under `expensiveChecks`, a change has a scenario with the command `pnpm run-ui-suite` and `- **Takes:** about 8 min` and no Expensive line, and the lead moves the task from design to build
- **THEN** the card's first tab is "Checks (1 expensive)", and its markdown is the text of the message before "**What changes**", trimmed
- **AND** after the user approves, the lead goes back to design with a reason, the designer adds a scenario, and the lead moves the task to build again
- **THEN** the second card's tabs are "Changes", then "Checks (1 expensive)", then the change's other tabs
- **AND** the second card's message contains "The project lists checks that contain `run-ui-suite` as expensive."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "the Checks tab comes first, and right after Changes on a re-approval"`
- **Takes:** about 2 s

### Requirement: The checklist asks that expensive checks are marked

The design checklist SHALL include an item that fails when a check runs a device or appearance matrix, compares pixels or screenshots, or runs a full UI suite, and its scenario has no `- **Expensive:**` line.

#### Scenario: The checklist asks about unmarked expensive checks

- **WHEN** the design checklist is built
- **THEN** it contains the item "Every check that runs a device or appearance matrix, compares pixels or screenshots, or runs a full UI suite has a `- **Expensive:** <why>` line in its scenario."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "the design checklist asks that matrix, pixel and full UI suite checks are marked expensive"`
- **Takes:** about 1 s

### Requirement: The plugin knows no project's checks

The code that finds expensive checks and the designer's instructions SHALL name no project, platform or test suite. Only a design's Expensive lines and the project's `expensiveChecks` list SHALL make a check expensive.

#### Scenario: The cost code and the designer prompt name no project or suite

- **WHEN** `plugins/lifecycle/src/check-cost.ts` and `plugins/lifecycle/prompts/designer.md` are read
- **THEN** neither matches, ignoring case, any of the words "pi-gui", "iOS", "iPhone", "Xcode", "xcodebuild", "simctl", "Playwright" or "Electron"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the cost code and the designer prompt name no project, platform or suite"`
- **Takes:** about 1 s
