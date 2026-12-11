## ADDED Requirements

### Requirement: The lead is offered a backlog task when leaving discuss

When `set_stage` moves a task from discuss to design in a project with a backlog, and no backlog task is passed or recorded, it SHALL first ask the user on a card whether to file a backlog task, unless the user declined before in this task. Only "Continue without one" SHALL let the stage change.

#### Scenario: Filing a task keeps discuss

- **WHEN** the lead of a task in discuss, in a project with a backlog and no recorded backlog task, calls `set_stage` with `stage: "design"` and the user picks "File a backlog task"
- **THEN** the reply says the stage stays discuss and names `task_create`, `dependencies`, `Related tasks:` and `backlog_task`, the task state file is unchanged, and the stage is still discuss
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "choosing to file a backlog task keeps the stage at discuss"`

#### Scenario: Declining moves on and is not asked again

- **WHEN** the user picks "Continue without one", then the lead calls `set_stage` with `stage: "discuss"` and then with `stage: "design"` again
- **THEN** the first call replies "Stage is now design" and the task state holds `"backlogOffer": "declined"`, and the card is shown only once over all calls
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "declining the backlog task moves to design and is not asked again"`

#### Scenario: A closed card keeps discuss

- **WHEN** the card is closed without an answer
- **THEN** the reply says the stage stays discuss and tells the lead to act on a following reply or wait, and the task state file is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "closing the backlog task card keeps the stage at discuss"`

#### Scenario: No card when a backlog task is known or the task ends

- **WHEN** in a project with a backlog the lead calls `set_stage` with `stage: "design"` and `backlog_task: "TASK-77"`, or calls it with `stage: "design"` after "TASK-77" was recorded, or, in a task with no pull request, calls it from discuss with `stage: "done"`, `outcome: "closed"` and a `reason`
- **THEN** no card is shown in any of these calls, the first two calls reply "Stage is now design", and the third call ends the task with the stage at done
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "no backlog task card when a task is passed, recorded, or the task ends"`

#### Scenario: No card without a backlog

- **WHEN** the project's primary checkout has no backlog and the lead calls `set_stage` with `stage: "design"` from discuss
- **THEN** no card is shown, the reply says "Stage is now design", and the task state has no `backlogOffer`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "no backlog task card in a project without a backlog"`

### Requirement: The lead is told about the backlog task offer

The Discuss section of `plugins/lifecycle/prompts/lead.md` and the text of `plugins/lifecycle/prompts/backlog.md` SHALL describe the card that `set_stage` shows when leaving discuss, and what to do after the user chooses to file a task: create it with the full context, link it to related tasks, and pass its ID as `backlog_task` to `set_stage`.

#### Scenario: Lead and backlog prompts describe the offer

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/backlog.md` are read
- **THEN** the Discuss section of `lead.md` and the text of `backlog.md` each mention the card ("File a backlog task"), `task_create`, `dependencies` and `Related tasks:`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead is told how to answer the backlog task offer"`
