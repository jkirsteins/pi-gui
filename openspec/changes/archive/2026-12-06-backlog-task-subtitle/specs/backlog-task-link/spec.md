# backlog-task-link Specification

## Purpose

Defines how a lifecycle task records the backlog task its work comes from, and how that backlog task's ID is carried in the titles of the task's lead and worker threads.

## ADDED Requirements

### Requirement: The lead records the backlog task

The `set_stage` tool SHALL accept an optional `backlog_task` parameter. An ID made of letters, a dash and a number, optionally followed by `.<number>` parts (for example `TASK-77` or `task-87.1`), SHALL be stored in the task state in upper case and SHALL stay there when later `set_stage` calls omit the parameter. Any other value SHALL be refused without changing the task state or the thread title.

#### Scenario: Recording a backlog task renames the lead

- **WHEN** the lead of a task named "Fix pnpm check on jk" in stage discuss calls `set_stage` with `stage: "discuss"` and `backlog_task: "task-77"`
- **THEN** `.pi/task/state.json` holds `"backlogTask": "TASK-77"` and the lead thread is named "[Discuss] TASK-77: Fix pnpm check on jk"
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

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/backlog.md` are read
- **THEN** the Discuss section of `lead.md` and the text of `backlog.md` each contain an instruction to pass the backlog task's ID as `backlog_task` to `set_stage`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead is told to record the backlog task id with set_stage"`
