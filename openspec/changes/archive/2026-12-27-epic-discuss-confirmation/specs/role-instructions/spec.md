## ADDED Requirements

### Requirement: The lead confirms an epic's understanding before the workflow plan

The lead's instructions SHALL say that when the work becomes an epic in discuss, the lead first gets the understanding of the whole epic confirmed with `set_stage`, `stage: "discuss"`, a `task_name` and the `understanding`, and the stage stays discuss. Only then does the lead file the parent task and its subtasks and call `propose_epic_plan`. The instructions SHALL say that `propose_epic_plan` is refused until the understanding is confirmed.

#### Scenario: The lead's instructions put the confirmation before the plan

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** the Discuss section has a line that names an epic, `set_stage` with `stage: "discuss"`, `understanding` and `propose_epic_plan`, and says the stage stays discuss and that `propose_epic_plan` is refused until the understanding is confirmed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead confirms an epic's understanding before the workflow plan"`
