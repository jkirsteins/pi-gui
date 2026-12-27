## ADDED Requirements

### Requirement: The understanding can be confirmed without leaving discuss

When the lead calls `set_stage` with `stage: "discuss"` while the task is in discuss and passes an `understanding`, `set_stage` SHALL show the same "Does this capture what you want?" card as a move to design, with the same options and the same decision rules. Only a yes SHALL store the text as `understanding`, together with the `task_name` and `backlog_task` of the call. The stage SHALL stay discuss after any answer. Anything but a yes SHALL leave the task state file unchanged.

#### Scenario: A yes in discuss stores the summary and keeps discuss

- **WHEN** the lead of a task in discuss with no task name calls `set_stage` with `stage: "discuss"`, `task_name: "Epic X"`, `backlog_task: "TASK-470"` and an `understanding`, once with the user picking "Yes, that's right" and once in a second task with the user picking "No, needs changes"
- **THEN** each call shows one card whose title's first line is "Does this capture what you want?", whose title after that line is exactly the `understanding` text, and whose options are exactly "Yes, that's right" and "No, needs changes"
- **AND** after the yes, the reply says "Stage is now discuss" and the task state holds stage discuss, task name "Epic X", backlog task "TASK-470" and the `understanding` text
- **AND** after the no, the reply says the stage stays discuss and the task state file is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/epic-confirmation.test.ts "a confirmed understanding in discuss is stored and the stage stays discuss"`

### Requirement: A workflow thread is named by its task without a stage tag

When pi-gui says a lead thread runs an epic workflow and its task has a name, the system SHALL name the thread as a lead is named, without the stage tag: "<backlog task>: <task name>" when a backlog task is linked, else the task name. This SHALL hold in every stage except done, which keeps its ending tag. A lead that runs no workflow SHALL keep its stage tag. The name SHALL be set at each run, after each `set_stage` call, and after each `propose_epic_plan` result.

#### Scenario: A running workflow thread confirms and loses the Discuss tag

- **WHEN** a lead thread whose task state is stage discuss with no task name, whose session name is "Session Boundary Error Resume", and for which the host says it runs a workflow, starts a run, then calls `set_stage` with `stage: "discuss"`, `task_name: "Epic X"`, `backlog_task: "TASK-470"` and an `understanding`, and the user picks "Yes, that's right"
- **THEN** after the run starts its name is "[Discuss] Session Boundary Error Resume", and after the call its name is "TASK-470: Epic X" and the task state holds the `understanding`
- **AND** a second lead with the same task state and the same call, for which the host says it runs no workflow, is named "[Discuss] TASK-470: Epic X"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/epic-confirmation.test.ts "a running workflow thread that confirms is named by its task without a stage tag"`

#### Scenario: An approved plan card drops the Discuss tag

- **WHEN** a lead thread whose task state is stage discuss with task name "Epic X", backlog task "TASK-470" and an `understanding` is named "[Discuss] TASK-470: Epic X", the host starts saying the thread runs a workflow, and the lifecycle plugin's `tool_result` handlers get a `propose_epic_plan` result
- **THEN** the thread's name is "TASK-470: Epic X" without a new run
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/epic-confirmation.test.ts "an approved plan card names the thread by its task without a stage tag"`
