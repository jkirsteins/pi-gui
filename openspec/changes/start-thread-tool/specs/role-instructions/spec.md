## ADDED Requirements

### Requirement: Threads that talk to the user offer out-of-scope findings on a card

A lead, and a thread with no parent outside an active task, SHALL get out-of-scope instructions when it can show cards: `prompts/out-of-scope.md` with a backlog (options "File a backlog task" and "Start a new thread"), `prompts/out-of-scope-no-backlog.md` without one (options "Start a new thread" and "Not now"). They say to ask once per finding with `ask_user` and act only after the user picks. Workers, helpers and other child threads SHALL NOT get them.

#### Scenario: Who gets the out-of-scope instructions

- **WHEN** `plugins/lifecycle/prompts/out-of-scope.md` and `plugins/lifecycle/prompts/out-of-scope-no-backlog.md` are read, and the lifecycle extension builds the system prompt of: (a) a lead in a task worktree whose primary checkout has `backlog/config.yml`, (b) a lead whose primary checkout has no backlog, (c) a thread with no parent in the primary checkout with `backlog/config.yml`, (d) an implementer with `backlog/config.yml`, (e) a helper (the flag `pi-gui-parent-session` set and no brief) with `backlog/config.yml`, and (f) a thread in the primary checkout with `backlog/config.yml` and the flag `pi-gui-parent-session` set
- **THEN** `out-of-scope.md` starts with the line `# Out-of-scope findings`, contains `ask_user` and "one card per finding", has a line that starts with ``- Call `ask_user`.`` and contains `Give the options "File a backlog task" and "Start a new thread".`, has the line `- Do neither before the user picks. If the user closes the card, do nothing more for that finding.`, mentions `task_create` only in a line that starts with ``- On "File a backlog task", create it with `task_create` ``, and mentions `start_thread` only in a line that starts with ``- On "Start a new thread", call `start_thread` ``
- **AND** `out-of-scope-no-backlog.md` starts with the line `# Out-of-scope findings`, contains `ask_user` and "one card per finding", has a line that starts with ``- Call `ask_user`.`` and contains `Give the options "Start a new thread" and "Not now".`, has the line `- On "Not now", or if the user closes the card, do nothing more for that finding.`, mentions `start_thread` only in a line that starts with ``- On "Start a new thread", call `start_thread` ``, and does not contain "File a backlog task"
- **AND** the system prompts of (a) and (c) contain the text of `out-of-scope.md`, the system prompt of (b) contains the text of `out-of-scope-no-backlog.md`, and the system prompts of (d), (e) and (f) contain no line `# Out-of-scope findings`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "only threads that talk to the user get the out-of-scope instructions"`

### Requirement: The babysitter reports out-of-scope comments to the lead

The babysitter's instructions SHALL tell it to report an out-of-scope review comment to the lead with `send_message_to_thread`, so the lead offers it to the user. They SHALL NOT tell the babysitter to create a backlog task.

#### Scenario: Out-of-scope comments go to the lead

- **WHEN** the babysitter's instructions (`plugins/lifecycle/prompts/babysitter.md`) are read
- **THEN** the line that starts with "   - out of scope:" contains "report it to the lead with `send_message_to_thread`", and the text does not contain "create a backlog task"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter reports out-of-scope comments to the lead"`

## MODIFIED Requirements

### Requirement: The lead keeps the backlog in step with the task

A lead in a project with a backlog SHALL get backlog upkeep instructions from `prompts/lead-backlog.md`. They cover the source task and its duplicates, In Progress at the start, offering out-of-scope issues as the out-of-scope instructions say, Done and archived duplicates after a merge or a `completed` ending, and acting on what the user already said after a `closed` ending, with no new question. Other roles, and a lead in a project without a backlog, SHALL NOT get them.

#### Scenario: The lead keeps the backlog in step with the task

- **WHEN** `plugins/lifecycle/prompts/lead-backlog.md` and `plugins/lifecycle/prompts/lead.md` are read, and the lifecycle extension builds the system prompt of a lead in a task worktree whose primary checkout has `backlog/config.yml`, of a lead whose primary checkout has no backlog, and of an implementer whose primary checkout has `backlog/config.yml`
- **THEN** `lead-backlog.md` starts with the line `# Backlog upkeep` and contains `task_search`, `backlog_task`, "In Progress", "Out-of-scope findings", "Done", `finalSummary`, "Duplicate of", `commentsAppend`, `task_archive`, "read-only", "same outcome" and "To Do", and does not contain "ask the user when you find it"
- **AND** the line of `lead-backlog.md` that starts with "- When the task ends as `closed`" does not contain the word "ask"
- **AND** the first system prompt contains the line `# Backlog upkeep`, and the second and third do not
- **AND** `lead.md` has no `## Backlog` section, and its Review section still contains "turn it into a backlog task"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead keeps the backlog in step with the task"`
