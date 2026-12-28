# backlog-task-link Specification

## Purpose

Defines how a lifecycle task records the backlog task its work comes from, and how that backlog task's ID is carried in the titles of the task's lead and worker threads.

## Requirements

### Requirement: The lead records the backlog task

The `set_stage` tool SHALL accept an optional `backlog_task` parameter. An ID made of letters, a dash and a number, optionally followed by `.<number>` parts (for example `TASK-77` or `task-87.1`), SHALL be stored in the task state in upper case and SHALL stay there when later `set_stage` calls omit the parameter. Any other value SHALL be refused without changing the task state or the thread title.

#### Scenario: Recording a backlog task renames the lead

- **WHEN** the lead of a task named "Fix pnpm check on jk" in stage discuss calls `set_stage` with `stage: "discuss"` and `backlog_task: "task-77"`
- **THEN** the task state holds `"backlogTask": "TASK-77"` and the lead thread is named "[Discuss] TASK-77: Fix pnpm check on jk"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-task.test.ts "set_stage records the backlog task and puts its id in the lead's title"`

#### Scenario: A subtask ID is accepted

- **WHEN** the lead calls `set_stage` with `backlog_task: "TASK-87.1"`
- **THEN** the task state holds "TASK-87.1" and the lead thread's name contains "TASK-87.1: "
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-task.test.ts "set_stage accepts a subtask id"`

#### Scenario: A malformed ID is refused

- **WHEN** the lead calls `set_stage` with `backlog_task` set to "77", to "fix it" or to "TASK-"
- **THEN** each call returns a refusal that names the expected form `<PREFIX>-<number>`, the task state file is unchanged and the thread name is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-task.test.ts "set_stage refuses a malformed backlog task id"`

#### Scenario: The ID stays through later stage changes

- **WHEN** a backlog task "TASK-77" has been recorded and the lead later calls `set_stage` without `backlog_task`
- **THEN** the task state still holds "TASK-77" and the lead thread's name still contains "TASK-77: "
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-task.test.ts "a recorded backlog task stays when later set_stage calls omit it"`

#### Scenario: No backlog task keeps today's title

- **WHEN** the lead calls `set_stage` with `task_name: "Fix pnpm check on jk"` and no `backlog_task`, and none was recorded before
- **THEN** the task state has no `backlogTask` and the lead thread is named "[Discuss] Fix pnpm check on jk"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-task.test.ts "a lead with no backlog task keeps the plain stage title"`

### Requirement: Worker threads carry the backlog task ID

A worker thread started with a brief in a task worktree whose task state holds a backlog task SHALL be named `<Role label>: <ID>: <task>`. Without a recorded backlog task it SHALL be named `<Role label>: <task>` as before.

#### Scenario: Worker in a task with a backlog task

- **WHEN** a thread in a task worktree whose state holds `backlogTask: "TASK-77"` receives the first message "Role: implementer | Effort: low | Task: Fix pnpm check on jk"
- **THEN** the thread is named "Implementer: TASK-77: Fix pnpm check on jk"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-task.test.ts "a worker started in a task with a backlog task gets the id in its title"`

#### Scenario: Worker in a task without a backlog task

- **WHEN** a thread in a task worktree whose state has no backlog task receives the first message "Role: implementer | Effort: low | Task: Fix pnpm check on jk"
- **THEN** the thread is named "Implementer: Fix pnpm check on jk"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-task.test.ts "a worker started in a task without a backlog task keeps the plain title"`

### Requirement: The lead is told to record the backlog task

The lead's instructions SHALL tell it to pass the backlog task's ID as `backlog_task` to `set_stage` whenever the work comes from a backlog task.

#### Scenario: Lead and backlog prompts mention backlog_task

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/lead-backlog.md` and `plugins/lifecycle/prompts/backlog.md` are read
- **THEN** the Discuss section of `lead.md` and the text of `lead-backlog.md` each contain an instruction to pass the backlog task's ID as `backlog_task` to `set_stage`
- **AND** `backlog.md`, which every thread with a backlog gets, Freeform threads included, contains neither `backlog_task` nor `set_stage`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead is told to record the backlog task id with set_stage"`

### Requirement: The lead is offered a backlog task when leaving discuss

When `set_stage` moves a task from discuss to design in a project with a backlog, and no backlog task is passed or recorded, it SHALL first ask the user on a card whether to file a backlog task, unless the user declined before in this task. Only "Continue without one" SHALL let the stage change.

#### Scenario: Filing a task keeps discuss

- **WHEN** the lead of a task in discuss, in a project with a backlog and no recorded backlog task, calls `set_stage` with `stage: "design"` and the user picks "File a backlog task"
- **THEN** the reply says the stage stays discuss and names `task_create`, `dependencies`, `Related tasks:` and `backlog_task`, the task state file is unchanged, and the stage is still discuss
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "choosing to file a backlog task keeps the stage at discuss"`

#### Scenario: Declining moves on and is not asked again

- **WHEN** the user picks "Continue without one", then the lead calls `set_stage` with `stage: "discuss"` and then with `stage: "design"` again
- **THEN** the first call replies "Stage is now design" and the task state holds `"backlogOffer": "declined"`, and the backlog task card is shown only once over all calls
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "declining the backlog task moves to design and is not asked again"`

#### Scenario: A closed card keeps discuss

- **WHEN** the card is closed without an answer
- **THEN** the reply says the stage stays discuss and tells the lead to act on a following reply or wait, and the task state file is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "closing the backlog task card keeps the stage at discuss"`

#### Scenario: No card when a backlog task is known or the task ends

- **WHEN** in a project with a backlog the lead calls `set_stage` with `stage: "design"` and `backlog_task: "TASK-77"`, or calls it with `stage: "design"` after "TASK-77" was recorded, or, in a task with no pull request, calls it from discuss with `stage: "done"`, `outcome: "closed"` and a `reason`
- **THEN** no backlog task card is shown in any of these calls, the first two calls reply "Stage is now design", and the third call ends the task with the stage at done
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "no backlog task card when a task is passed, recorded, or the task ends"`

#### Scenario: No card without a backlog

- **WHEN** the project's primary checkout has no backlog and the lead calls `set_stage` with `stage: "design"` from discuss
- **THEN** no backlog task card is shown, the reply says "Stage is now design", and the task state has no `backlogOffer`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "no backlog task card in a project without a backlog"`

### Requirement: The lead is told about the backlog task offer

The Discuss section of `plugins/lifecycle/prompts/lead.md` and the lead's backlog upkeep instructions (`plugins/lifecycle/prompts/lead-backlog.md`) SHALL describe the card that `set_stage` shows when leaving discuss, and what to do after the user chooses to file a task: create it with the full context, link it to related tasks, and pass its ID as `backlog_task` to `set_stage`.

#### Scenario: Lead and backlog prompts describe the offer

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/lead-backlog.md` are read
- **THEN** the Discuss section of `lead.md` and the text of `lead-backlog.md` each mention the card ("File a backlog task"), `task_create`, `dependencies` and `Related tasks:`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead is told how to answer the backlog task offer"`

### Requirement: The backlog task card comes before the understanding card

When both cards apply to one move from discuss to design, the backlog task card SHALL come first. "File a backlog task" SHALL refuse the call before the understanding card is shown. A "Continue without one" answer SHALL be kept even when the understanding is not confirmed in the same call.

#### Scenario: The backlog task card comes before the understanding card

- **WHEN** in a project with a backlog and no recorded backlog task, the lead calls `set_stage` with `stage: "design"` and an `understanding` three times: first the user picks "File a backlog task"; then the user picks "Continue without one" and then "No, needs changes"; then the user picks "Yes, that's right"
- **THEN** the first call shows only the backlog task card; the second call shows the backlog task card and then the card "Does this capture what you want?", keeps the stage at discuss, and leaves the task state with `"backlogOffer": "declined"` and no `understanding`; the third call shows only the card "Does this capture what you want?" and replies "Stage is now design"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "the backlog task card comes before the understanding card and its decline is kept"`
