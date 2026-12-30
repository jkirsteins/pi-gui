## MODIFIED Requirements

### Requirement: The lead is told to record the backlog task

The lead's instructions SHALL tell it to pass the backlog task's ID as `backlog_task` to `set_stage` whenever the work comes from a backlog task.

#### Scenario: Lead and backlog prompts mention backlog_task

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/lead-backlog.md` and `plugins/lifecycle/prompts/backlog.md` are read
- **THEN** the Discuss section of `lead.md` and the text of `lead-backlog.md` each contain an instruction to pass the backlog task's ID as `backlog_task` to `set_stage`
- **AND** `backlog.md`, which every thread with a backlog gets, Freeform threads included, contains neither `backlog_task` nor `set_stage`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead is told to record the backlog task id with set_stage"`

### Requirement: The lead is told about the backlog task offer

The Discuss section of `plugins/lifecycle/prompts/lead.md` and the lead's backlog upkeep instructions (`plugins/lifecycle/prompts/lead-backlog.md`) SHALL describe the card that `set_stage` shows when leaving discuss, and what to do after the user chooses to file a task: create it with the full context, link it to related tasks, and pass its ID as `backlog_task` to `set_stage`.

#### Scenario: Lead and backlog prompts describe the offer

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/lead-backlog.md` are read
- **THEN** the Discuss section of `lead.md` and the text of `lead-backlog.md` each mention the card ("File a backlog task"), `task_create`, `dependencies` and `Related tasks:`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead is told how to answer the backlog task offer"`

