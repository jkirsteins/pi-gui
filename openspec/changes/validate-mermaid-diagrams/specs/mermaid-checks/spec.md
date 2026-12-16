## ADDED Requirements

### Requirement: Card tools refuse Mermaid that does not parse

In pi-gui, lifecycle tools SHALL check each closed `mermaid` block (one the transcript draws) in the texts they show as markdown on a card: `ask_user` `context`; `set_stage` `understanding`, `summary` and `reason`; and the `reason` of `switch_task_kind` and `amend_contract`. When a block does not parse, the tool SHALL refuse the call before a card shows or the task state changes. The refusal SHALL name the tool, field, block and fence line, give Mermaid's short error, and ask for a fixed call.

#### Scenario: A card with a broken diagram is refused, and the fixed diagram shows on the card

- **WHEN** in the desktop app a scripted model calls the lifecycle's `ask_user` with the question "Is this the flow?", two options, and a `context` whose line 3 opens a closed `mermaid` block that holds the 12-line sequence diagram in `design.md` (Decision 7), whose line 9 is `    R->>R: verify chain, app id, counter; remember key`
- **THEN** the tool result the model gets contains "ask_user was refused", "In context:", "Mermaid block 1 (its fence starts on line 3)", and the three lines "Parse error on line 9:", "...ounter; remember key  else later connec" and "-----------------------^", and does not contain "Expecting"
- **WHEN** the model then calls `ask_user` again with the same diagram, where `counter; remember key` is now `counter, remember key`
- **THEN** a question card shows, and its body has one `mermaid-block` with `data-state="diagram"` whose `svg` contains "remember key"
- **AND** after the user picks the first option, the transcript has exactly one question record
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-checks.spec.ts -g "a card with a broken diagram is refused and the fixed diagram shows on the card"`

#### Scenario: Every card text of the lifecycle tools is checked before a card shows

- **WHEN** the lifecycle runs with a Mermaid check that answers "Parse error on line 1:" for every text that contains `BROKEN` and nothing for other texts, and the lead makes each of these calls in its own task: `ask_user` with a `context` that contains `BROKEN`; `set_stage` from discuss to design with a `task_name` and an `understanding` that contains `BROKEN`; `set_stage` from review to monitor with a `summary` that contains `BROKEN`; `set_stage` to done with outcome `closed` and a `reason` that contains `BROKEN`; `switch_task_kind` in design to `plan` with a `reason` that contains `BROKEN`; and `amend_contract` in review with a `reason` that contains `BROKEN`
- **THEN** each reply starts with the tool's name followed by " was refused", and contains "In <field>:" for the field that holds `BROKEN`, and "Parse error on line 1:"
- **AND** the check received that field's exact text
- **AND** no `select` card and no `confirm` card was shown, and the bytes of the task's `state.json` did not change
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/mermaid-check.test.ts "every card text of the lifecycle tools is checked before a card shows"`

### Requirement: Card tools check a field as the card shows it

A card tool SHALL check each field with its leading and trailing whitespace removed, as the card shows it, and SHALL give line numbers of the field as it was sent. A card joins a field with other markdown, so the tool SHALL also refuse a field that leaves a block open at its end, such as a code fence or an HTML comment, and SHALL name the line where that block starts. A block that closes before the field ends is not open.

#### Scenario: Card fields are checked as the card shows them, and a field that leaves a block open is refused

- **WHEN** the lifecycle runs with pi-gui's card check, and the lead makes each of these calls in its own task: (a) `ask_user` with a `context` of four spaces followed by a closed `mermaid` block `flowchart TD` / `A-->`; (b) `set_stage` from discuss to design with a `task_name` and an `understanding` of one newline followed by the text of (a); (c) `amend_contract` in review of a Plan task whose plan changed since approval, with a `reason` of "The flow changes:", an empty line, and an open `mermaid` fence `flowchart TD` / `A-->`; (d) `set_stage` to done with outcome `closed`, the `reason` of (c), and the `summary` "```"; (e) `set_stage` to done with outcome `closed`, the `reason` "Dropped.", an empty line and `<!-- draft notes`, and the `summary` of the lines "```", "-->", "```mermaid", "flowchart TD", "A-->" and "```"
- **THEN** (a) is refused with "In context:" and "Mermaid block 1 (its fence starts on line 1) does not parse:", and (b) with "In understanding:" and "Mermaid block 1 (its fence starts on line 2) does not parse:"
- **AND** (c) is refused with "In reason:" and "The code fence that starts on line 3 is not closed."
- **AND** (d) is refused with "In summary:" and "The code fence that starts on line 1 is not closed.", and with "In reason:" and "The code fence that starts on line 3 is not closed."
- **AND** (e) is refused with "In reason:" and "The block that starts on line 3 is not closed", and does not contain "In summary:"
- **AND** in each of these tasks no `select` card and no `confirm` card was shown, and the bytes of `state.json` did not change
- **WHEN** in another task the lead calls `ask_user` with a `context` of the lines "> ```", "> npm test", "" and "Then merge."
- **THEN** the question card is shown
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mermaid-check.spec.ts -g "card fields are checked as the card shows them and a field that leaves a block open is refused"`

### Requirement: The validate_mermaid tool checks diagrams on request

pi-gui SHALL give every thread a `validate_mermaid` tool that takes `markdown`. It SHALL report each closed `mermaid` block that does not parse in the same words as a card tool's refusal. When every block parses, it SHALL say so with the number of blocks. When there is no closed `mermaid` block, it SHALL say so and tell the model to close its fences.

#### Scenario: validate_mermaid reports the broken block and passes the fixed one

- **WHEN** `validate_mermaid` gets markdown whose line 3 opens a closed `mermaid` block with a valid flowchart, whose line 8 opens a closed `mermaid` block with the 12-line sequence diagram in `design.md` (Decision 7), and which ends with an open `mermaid` fence whose source is `flowchart TD` / `  A-->`
- **THEN** the result contains "Mermaid block 2 (its fence starts on line 8)" and the three lines "Parse error on line 9:", "...ounter; remember key  else later connec" and "-----------------------^"
- **AND** it does not contain "Expecting", "Mermaid block 1" or "Mermaid block 3"
- **WHEN** it gets the same markdown with `counter; remember key` changed to `counter, remember key`
- **THEN** the result is exactly "Mermaid blocks checked: 2. All parse."
- **WHEN** it gets markdown that has only the open fence
- **THEN** the result starts with "No closed mermaid block was found."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mermaid-check.spec.ts -g "validate_mermaid reports the broken block and passes the fixed one"`
