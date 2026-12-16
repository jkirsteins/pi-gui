## ADDED Requirements

### Requirement: The lead chooses designer effort by a rule

The lead's instructions SHALL tell the lead to start a designer at `medium` by default, and at `high` only for a hard or broad design, or when an earlier designer on the task failed a gate because it skipped work. They SHALL say that `high` needs a second line `Reason: <why>` and that the plugin refuses a brief without it. They SHALL no longer tell the lead to choose the designer's effort from the difficulty of the design.

#### Scenario: Medium by default, high for hard or broad designs with a reason

- **WHEN** the Design section of the lead's instructions (`plugins/lifecycle/prompts/lead.md`) is read
- **THEN** it has a list item that says the designer's effort is `medium` by default, a list item that says `high` is only for a hard or broad design or when an earlier designer on this task failed a gate because it skipped work, and a line that says `high` needs a second line `Reason: <why>` and that the plugin refuses a brief without it; and the whole file no longer contains "Choose the effort from the difficulty of the design"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead starts designers at medium and raises them to high only with a reason"`
