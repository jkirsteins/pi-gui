## MODIFIED Requirements

### Requirement: Designer instructions

The plugin SHALL have designer instructions (`plugins/lifecycle/prompts/designer.md`) that tell the designer to test assumptions in spikes, write the change with every scenario's check, keep to `openspec/` without committing, pass `check_gate` for build, and take questions to the lead instead of guessing. In a Spec task, they SHALL tell the designer to write `design.md` with a `## Review bar` section that says what the checks prove and what they leave out.

#### Scenario: The designer's instructions cover its whole job

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it starts with `# Your role: designer` and covers spikes outside the worktree, the OpenSpec CLI, mapping every scenario to its check in the `## Scenario checks` section of the change's `tasks.md`, editing only `openspec/`, not committing, `check_gate` for build, questions to the lead, and reporting with `send_message_to_thread`
- **AND** one line says that in a Spec task `design.md` has a `## Review bar` section, which says what the scenario checks prove and what they leave out, that what they leave out is an accepted risk, and that the user approves the bar with the design
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer instructions cover spikes, scenario checks in tasks.md, check_gate build and reporting to the lead"`

### Requirement: Review fixes are amended in review and re-checked at monitor

The designer's instructions SHALL say that fixing tests or code so a check passes is not a contract change, and that the designer edits a changed contract in review. The lead's instructions SHALL keep the task in review, call `amend_contract` after the fixes are pushed, and say the pr and monitor gates skip a check that passed on the same code.

#### Scenario: Amend in review and re-check at monitor in both prompts

- **WHEN** the Review section of `plugins/lifecycle/prompts/lead.md` and the "Review findings" section of `plugins/lifecycle/prompts/designer.md` are read
- **THEN** one line of the designer's section says that fixing a test, adding a regression test, or changing code so a check passes is not a contract change, as long as every scenario's text and the check command `tasks.md` maps to it stay the same
- **AND** one line of the designer's section says that when a fix changes what a scenario says, the designer edits the delta specs (in a Plan task, the plan file) in the review stage, maps every new or changed scenario to its check in the `## Scenario checks` section of `tasks.md`, reports each added, removed or reworded scenario to the lead, and that the task does not go back to design
- **AND** one line of the lead's section says the task stays in review and does not go back to design, says to call `amend_contract` with a `reason` after the implementer reports the fixes pushed and before the second pass, and says it stays the same fix round
- **AND** one line of the lead's section says that in a Spec task the `set_stage` call with `stage: "monitor"` runs every scenario check on the final code, skips a check that already passed on the same code, and that a failing check goes to the implementer before `set_stage` with `stage: "monitor"` is called again
- **AND** the PR section of the lead's instructions says the `set_stage` call with `stage: "pr"` runs every check and that a check that already passed on the same code is not run again, and no longer says it "re-runs every check"
- **AND** neither file contains "Send the implementer the fixes only after the user approves the changed contract" or "The lead takes the task back to design"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "review fixes are amended in review and re-checked at monitor"`

### Requirement: The reviewer judges checks against the review bar

The reviewer's instructions SHALL make its one full review judge each scenario's check, as mapped in the change's `tasks.md`, against the review bar in the change's `design.md`. What the bar leaves out SHALL be an accepted risk. A check gap SHALL be BLOCKING only when the reviewer ran the check against a failure the bar covers and the check still passed. The instructions SHALL tell the reviewer not to re-run the change's checks, and to run a test only to reproduce a finding.

#### Scenario: Checks are judged against the review bar

- **WHEN** the first pass of the reviewer's instructions (`plugins/lifecycle/prompts/reviewer.md`) is read
- **THEN** one line says to judge each scenario's check, mapped in the `## Scenario checks` section of the change's `tasks.md`, against the review bar in the change's `design.md`, that what the bar leaves out is an accepted risk, and that a check gap is BLOCKING only under rule 3, after the reviewer ran the check against a failure the bar covers and it still passed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer judges each check against the review bar"`

#### Scenario: The reviewer does not re-run the checks

- **WHEN** the reviewer's instructions are read
- **THEN** they say the PR gate already ran the change's checks, that the reviewer does not re-run them, and that it runs a test only to reproduce a finding
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer does not re-run the change's checks except to reproduce a finding"`

## ADDED Requirements

### Requirement: The prompts and checklists put scenario checks in tasks.md

Rule 2 of the shared rules (`plugins/lifecycle/prompts/always.md`) SHALL say that specs carry no check commands, and that the change's `tasks.md` maps each scenario to its check in a `## Scenario checks` section. The implementer and babysitter instructions and the design and amendment checklists SHALL name that section. No prompt or checklist SHALL mention `Verified by` lines.

#### Scenario: Rule 2, the role lines and the checklists name the mapping

- **WHEN** `plugins/lifecycle/prompts/always.md` and every file under `plugins/lifecycle/prompts` and `plugins/lifecycle/src` are read
- **THEN** rule 2 of `always.md` says that specs carry no check commands, and that `tasks.md` maps each scenario in a `## Scenario checks` section under a `###` capability heading and a `####` requirement heading, one line per scenario
- **AND** `implementer.md` and `babysitter.md` each have a line that names the `## Scenario checks` section of the change's `tasks.md`
- **AND** the prompt that `buildGatePrompt` builds for the design check names the `## Scenario checks` section of tasks.md, and the one it builds for the amendment check names each scenario's "Check:" line
- **AND** no file under `plugins/lifecycle/prompts` or `plugins/lifecycle/src` contains the text "Verified by"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the prompts and gate checklists put scenario checks in tasks.md and none mentions Verified by"`
