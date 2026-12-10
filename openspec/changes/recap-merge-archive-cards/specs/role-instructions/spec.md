## ADDED Requirements

### Requirement: The lead keeps the backlog in step with the task

The lead's instructions SHALL have a Backlog section that covers: finding the source task and its duplicates before design, setting the source task to In Progress, filing out-of-scope issues only after the user agrees, setting the source task to Done and archiving linked duplicates after a merge or a `completed` ending, and asking the user what happens to the source task after a `closed` ending. Review NOTE findings SHALL still become backlog tasks.

#### Scenario: The lead keeps the backlog in step with the task

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** a `## Backlog` section exists and contains `task_search`, `backlog_task`, "In Progress", "ask the user before you file it", "Done", `finalSummary`, "Duplicate of", `commentsAppend`, `task_archive`, "read-only", "same outcome" and "To Do"
- **AND** the Review section still contains "turn it into a backlog task"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead keeps the backlog in step with the task"`

### Requirement: The lead writes the recap for the end-of-task cards

The lead's instructions SHALL tell the lead to pass a `summary` to `set_stage` at monitor and at done, for every ending. They SHALL say it holds what changed and one line per backlog change, in at most 800 characters, and how to update it. The `summary` description of `set_stage` SHALL name monitor, done and the limit.

#### Scenario: The lead passes a short summary at monitor and done

- **WHEN** the lead's instructions are read and the lifecycle extension is loaded with a fake `pi` that records registered tools
- **THEN** the Review section's call with `stage: "monitor"` mentions a `summary`
- **AND** the Monitor section contains "800 characters", "No backlog changes.", "at the current stage", and a call with `stage: "done"` that mentions a `summary`
- **AND** the Ending without merging section mentions a `summary` for both `outcome: "completed"` and `outcome: "closed"`
- **AND** the `set_stage` tool has a `summary` property whose description contains "monitor", "done" and "800"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead passes a short summary at monitor and done"`
