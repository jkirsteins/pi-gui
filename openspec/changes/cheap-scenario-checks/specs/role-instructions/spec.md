## ADDED Requirements

### Requirement: The designer prefers cheap checks and states their cost

The designer instructions SHALL tell the designer to give every scenario a Takes line, to prefer one cheap check per behaviour, to let checks that share a slow setup share one run, and to mark a check expensive when it runs a device or appearance matrix, compares pixels or runs a full UI suite.

#### Scenario: The designer's instructions cover check cost

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it has the line "- In a Spec task, give every scenario a line right under its \"Verified by\" line that says roughly how long the check takes, exactly: `- **Takes:** about <number> s` (or `min`, or `h`). Estimate it from the kind of check: a named unit test takes seconds, a run that launches an app or a simulator takes minutes. The design gate refuses a scenario without it."
- **AND** it has the line "- Prefer one cheap check per behaviour: a unit test over an end-to-end run, and one representative case over a matrix. Checks that share a slow setup, for example a simulator or app launch, share one run: give their scenarios the same \"Verified by\" command."
- **AND** it has the line "- Mark a check expensive when it runs a device or appearance matrix, compares pixels or screenshots, or runs a full UI suite: add the line `- **Expensive:** <why>` under its Takes line. The project can list more expensive checks under `expensiveChecks` in `openspec/lifecycle.json`. The approval card lists every expensive check first, and confirming the design approves them."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer states each check's duration, prefers cheap checks and marks expensive ones"`
- **Takes:** about 1 s
