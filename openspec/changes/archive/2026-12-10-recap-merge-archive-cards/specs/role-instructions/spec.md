## ADDED Requirements

### Requirement: The lead keeps the backlog in step with the task

A lead in a project with a backlog SHALL get backlog upkeep instructions from `prompts/lead-backlog.md`. They cover the source task and its duplicates, In Progress at the start, filing out-of-scope issues only after the user agrees, Done and archived duplicates after a merge or a `completed` ending, and acting on what the user already said after a `closed` ending, with no new question. Other roles, and a lead in a project without a backlog, SHALL NOT get them.

#### Scenario: The lead keeps the backlog in step with the task

- **WHEN** `plugins/lifecycle/prompts/lead-backlog.md` and `plugins/lifecycle/prompts/lead.md` are read, and the lifecycle extension builds the system prompt of a lead in a task worktree whose primary checkout has `backlog/config.yml`, of a lead whose primary checkout has no backlog, and of an implementer whose primary checkout has `backlog/config.yml`
- **THEN** `lead-backlog.md` starts with the line `# Backlog upkeep` and contains `task_search`, `backlog_task`, "In Progress", "ask the user when you find it", "Done", `finalSummary`, "Duplicate of", `commentsAppend`, `task_archive`, "read-only", "same outcome" and "To Do"
- **AND** the line of `lead-backlog.md` that starts with "- When the task ends as `closed`" does not contain the word "ask"
- **AND** the first system prompt contains the line `# Backlog upkeep`, and the second and third do not
- **AND** `lead.md` has no `## Backlog` section, and its Review section still contains "turn it into a backlog task"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead keeps the backlog in step with the task"`

### Requirement: The lead writes the recap for the end-of-task cards

The lead's instructions SHALL tell the lead to pass a `summary` to `set_stage` when entering monitor and done, and to update it with another call if something changes. They SHALL say what it holds (what was achieved, the backlog task and the backlog changes, in at most 800 characters) and that the card already shows the pull request. The `summary` description of `set_stage` SHALL name monitor, done and the limit.

#### Scenario: The lead passes a short summary at monitor and done

- **WHEN** the lead's instructions are read and the lifecycle extension is loaded with a fake `pi` that records registered tools
- **THEN** the Review section's call with `stage: "monitor"` mentions a `summary`
- **AND** the Monitor section contains "already shows the pull request", "one or two sentences", "the backlog task", "No backlog changes.", "800 characters" and "another `set_stage` call", and a call with `stage: "done"` that mentions a `summary`
- **AND** the Monitor section does not contain "The card already shows the task name"
- **AND** the Ending without merging section mentions a `summary` for both `outcome: "completed"` and `outcome: "closed"`
- **AND** the `set_stage` tool has a `summary` property whose description contains "monitor", "done" and "800"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead passes a short summary at monitor and done"`
