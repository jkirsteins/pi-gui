## ADDED Requirements

### Requirement: The designer prefers cheap checks and states their cost

Rule 2 of the shared rules SHALL show the cost line under each scenario check line. The designer instructions SHALL tell the designer to give every check a rough duration, to prefer one cheap check per behaviour, to let checks that share a slow setup share one run, and to mark a check expensive when it runs a device or appearance matrix, compares pixels or runs a full UI suite.

#### Scenario: The rules and the designer's instructions cover check cost

- **WHEN** `plugins/lifecycle/prompts/always.md` and `plugins/lifecycle/prompts/designer.md` are read
- **THEN** rule 2 of `always.md` contains "then one line per scenario, exactly `- <scenario name>: \`<command>\``, and right under it a cost line indented two spaces, exactly `(about <number> s|min|h)`, with `, expensive: <why>` before the closing bracket when the check is expensive."
- **AND** `designer.md` has the line "- Give every check a cost line with a rough duration, as rule 2 shows: `(about <number> s)`, or `min`, or `h`. Estimate it from the kind of check: a named unit test takes seconds, a run that launches an app or a simulator takes minutes. The design gate refuses a check without it."
- **AND** it has the line "- Prefer one cheap check per behaviour: a unit test over an end-to-end run, and one representative case over a matrix. Checks that share a slow setup, for example a simulator or app launch, share one run: map their scenarios to the same command."
- **AND** it has the line "- Mark a check expensive when it runs a device or appearance matrix, compares pixels or screenshots, or runs a full UI suite: write `expensive: <why>` after the duration in its cost line. The project can list more expensive checks under `expensiveChecks` in `openspec/lifecycle.json`. The approval card lists every expensive check first, and confirming the design approves them."
