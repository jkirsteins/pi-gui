## MODIFIED Requirements

### Requirement: Threads that talk to the user offer out-of-scope findings on a card

A lead, and a thread with no parent outside an active task, SHALL get out-of-scope instructions: `prompts/out-of-scope.md` with a backlog (four options, one of them "Accept, no backlog task" and one "Fix it in current scope"), `prompts/out-of-scope-no-backlog.md` without one ("Start a new thread", "Fix it in current scope", "Not now"). They ask once per finding with `ask_user` and act only on the pick. Workers, helpers and other child threads SHALL NOT get them.

#### Scenario: Who gets the out-of-scope instructions

- **WHEN** `plugins/lifecycle/prompts/out-of-scope.md` and `plugins/lifecycle/prompts/out-of-scope-no-backlog.md` are read, and the lifecycle extension builds the system prompt of: (a) a lead in a task worktree whose primary checkout has `backlog/config.yml`, (b) a lead whose primary checkout has no backlog, (c) a thread with no parent in the primary checkout with `backlog/config.yml`, (d) an implementer with `backlog/config.yml`, (e) a helper (the flag `pi-gui-parent-session` set and no brief) with `backlog/config.yml`, and (f) a thread in the primary checkout with `backlog/config.yml` and the flag `pi-gui-parent-session` set
- **THEN** `out-of-scope.md` starts with the line `# Out-of-scope findings`, contains `ask_user` and "one card per finding", has a line that starts with ``- Call `ask_user`.`` and contains `Give the options "File a backlog task", "Start a new thread", "Accept, no backlog task" and "Fix it in current scope".`, has the line `- On "Fix it in current scope", if you lead a task, follow the Findings in scope section. Otherwise make it part of the work you are doing.`, has the line `- Do nothing before the user picks.`, has the line `- On "Accept, no backlog task", or if the user closes the card, do nothing more for that finding.`, mentions `task_create` only in a line that starts with ``- On "File a backlog task", create it with `task_create` ``, and mentions `start_thread` only in a line that starts with ``- On "Start a new thread", call `start_thread` ``
- **AND** `out-of-scope-no-backlog.md` starts with the line `# Out-of-scope findings`, contains `ask_user` and "one card per finding", has a line that starts with ``- Call `ask_user`.`` and contains `Give the options "Start a new thread", "Fix it in current scope" and "Not now".`, has the line `- On "Fix it in current scope", if you lead a task, follow the Findings in scope section. Otherwise make it part of the work you are doing.`, has the line `- On "Not now", or if the user closes the card, do nothing more for that finding.`, mentions `start_thread` only in a line that starts with ``- On "Start a new thread", call `start_thread` ``, and does not contain "File a backlog task" or "Accept, no backlog task"
- **AND** the system prompts of (a) and (c) contain the text of `out-of-scope.md`, the system prompt of (b) contains the text of `out-of-scope-no-backlog.md`, and the system prompts of (d), (e) and (f) contain no line `# Out-of-scope findings`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "only threads that talk to the user get the out-of-scope instructions"`

### Requirement: The lead keeps the backlog in step with the task

A lead in a project with a backlog SHALL get backlog upkeep instructions from `prompts/lead-backlog.md`: the source task and its duplicates, In Progress at the start, out-of-scope issues and review NOTEs offered on the out-of-scope card, Done and archived duplicates after a merge or a `completed` ending, and acting on what the user already said after a `closed` ending, with no new question. Other roles and a lead without a backlog SHALL NOT get them.

#### Scenario: The lead keeps the backlog in step with the task

- **WHEN** `plugins/lifecycle/prompts/lead-backlog.md`, `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/backlog.md` are read, and the lifecycle extension builds the system prompt of a lead in a task worktree whose primary checkout has `backlog/config.yml`, of a lead whose primary checkout has no backlog, and of an implementer whose primary checkout has `backlog/config.yml`
- **THEN** `lead-backlog.md` starts with the line `# Backlog upkeep` and contains `task_search`, `backlog_task`, "In Progress", "Out-of-scope findings", "Done", `finalSummary`, "Duplicate of", `commentsAppend`, `task_archive`, "read-only", "same outcome" and "To Do", and does not contain "ask the user when you find it" or "without that card"
- **AND** `lead-backlog.md` has the line `- When you or a worker find an issue that is out of scope, or the reviewer reports a NOTE, offer it to the user as the Out-of-scope findings section says.`
- **AND** the line of `lead-backlog.md` that starts with "- When the task ends as `closed`" does not contain the word "ask"
- **AND** the first system prompt contains the line `# Backlog upkeep`, and the second and third do not
- **AND** `lead.md` has no `## Backlog` section, its Review section has the line `- For each NOTE, show the user one card as the Out-of-scope findings section says. Fix a NOTE only after the user picks "Fix it in current scope".`, and its Review section does not contain "turn it into a backlog task"
- **AND** `backlog.md` has the line `Ideas, follow-ups, review notes and anything outside the current change never go into a loose file. They go into the current change only when the user picks "Fix it in current scope". The ones the user keeps for later go to the project backlog.`, and does not contain "never go into the current change"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead keeps the backlog in step with the task"`

## ADDED Requirements

### Requirement: A finding the user picks for the current scope goes through the contract

After the user picks "Fix it in current scope", the lead SHALL bring the finding into the contract before anything is built: through the brief in discuss, the designer in design, and back to design with a `reason` in build, pr, review and monitor. The designer SHALL restore an archived change when design is reopened, and the implementer SHALL turn a ready pull request back into a draft.

#### Scenario: The lead brings a finding picked for the current scope into the contract

- **WHEN** `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/designer.md` are read
- **THEN** the `## Findings in scope` section of `lead.md` has the lines `When the user picks "Fix it in current scope" on an out-of-scope card, the finding joins this task. Nothing is built outside the approved contract.`, `- In discuss, add the finding to your understanding summary and to the designer's brief.`, `` - In design, send the finding to the designer with `send_message_to_thread`. The user approves it with the rest of the contract. ``, `` - In build, pr, review and monitor (Merge), call `set_stage` with `stage: "design"` and a `reason` that names the finding, then send it to the designer, in review together with the BLOCKING lines of the current fix round. The user approves the changed contract on the next approval card, before anything is built. `` and `` - If the change is already archived, tell the designer to restore it. If the pull request is already ready, tell the implementer to turn it back into a draft with `gh pr ready --undo`, because the review gate needs a draft. ``, and does not contain `amend_contract`
- **AND** `designer.md` has the line `` - If design is reopened after the change was archived, restore it first: move `openspec/changes/archive/<date>-<name>/` back to `openspec/changes/<name>/`, and reset each main spec under `openspec/specs/` that the archive changed to its text on the base branch (`git show origin/<base>:<path>`). The final archive then applies the change once. ``, and does not contain "A finding the user picked for the current scope"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead brings a finding picked for the current scope into the contract"`
