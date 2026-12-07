## Purpose

Gives every task a kind, Spec or Plan, so work that changes no product behaviour can run the whole lifecycle against a plan instead of an OpenSpec change. Only the user chooses or changes the kind.

## ADDED Requirements

### Requirement: A task has a kind

The system SHALL keep a task's kind in its task state. The kind SHALL be Plan when the state says `plan`, and Spec otherwise, including for state written before kinds existed.

#### Scenario: Kind round-trips and defaults to Spec

- **WHEN** task state is written with kind `plan` and read back, and state files are read that have no kind, and the kind `"banana"`
- **THEN** the first reads as Plan, and the other two read as Spec
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a task's kind is saved and read back, and anything but plan reads as Spec"`

### Requirement: A new task takes its kind from the thread's start flag

The lifecycle SHALL register the string extension flag `pi-gui-task-kind`. When a lead thread creates its task's state, the kind SHALL be Plan if the flag is `plan` and Spec otherwise. The flag SHALL NOT change the kind of a task whose state already exists.

#### Scenario: A thread started as Plan creates a Plan task

- **WHEN** the lifecycle extension is loaded with a fake `pi` whose flag `pi-gui-task-kind` is `plan`, in a temporary git task worktree of a repository with `openspec/config.yaml` and no task state, and a plain first message arrives
- **THEN** the task state is written with stage discuss and kind Plan
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-kind.test.ts "a lead started with the plan flag creates a Plan task"`

#### Scenario: Without the flag the task is a Spec

- **WHEN** the same happens with no `pi-gui-task-kind` flag, and again with the flag set to `spec`
- **THEN** both task states read as Spec
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-kind.test.ts "a lead started without the plan flag creates a Spec task"`

#### Scenario: The flag does not change an existing task

- **WHEN** a task worktree already has task state of kind Spec in stage design, and a lead whose flag `pi-gui-task-kind` is `plan` receives a message
- **THEN** the task state is unchanged and still reads as Spec
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-kind.test.ts "the plan flag does not change a task that already exists"`

### Requirement: The kind is shown to agents and to the user

The task state given to every role SHALL name the kind. For a Plan task it SHALL name the plan file's absolute path and SHALL NOT name an OpenSpec change. For a Spec task it SHALL name the OpenSpec change as before. The lifecycle's first message in a thread SHALL name the kind.

#### Scenario: Task state for a Plan task and a Spec task

- **WHEN** `before_agent_start` runs for a lead in a Plan task in stage design, and for a lead in a Spec task with change `greeting`
- **THEN** the Plan task's system prompt contains `- Kind: Plan`, a line `- Plan file: ` followed by the absolute path of `plan.md` in the task folder, and no `OpenSpec change` line
- **AND** the Spec task's system prompt contains `- Kind: Spec` and `- OpenSpec change: openspec/changes/greeting/`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-kind.test.ts "the task state names the kind, and the plan file only for a Plan task"`

#### Scenario: The first lifecycle message names the kind

- **WHEN** a lead in a Plan task and a lead in a Spec task each start their first run
- **THEN** the lifecycle message shown in the thread contains `kind Plan` for the first and `kind Spec` for the second
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-kind.test.ts "the lifecycle's first message names the task's kind"`

### Requirement: Only the user switches a task's kind

The lifecycle SHALL give the lead a tool `switch_task_kind` with a required `kind` (`spec` or `plan`) and a required `reason`. It SHALL ask the user on a confirm card titled "Switch this task to a Plan?" or "Switch this task to a Spec?", whose message holds the reason. Only a confirmed card SHALL change the kind.

#### Scenario: The user confirms a switch to Plan

- **WHEN** a lead in a Spec task in stage design, with change `greeting` and a recorded designer worker, calls `switch_task_kind` with kind `plan` and reason "Only test fixes", and the fake `confirm` answers yes
- **THEN** `confirm` was called once with the title "Switch this task to a Plan?", a message containing "Only test fixes" and `openspec/changes/greeting/`, and options carrying an `AbortSignal`
- **AND** the task state reads as Plan, stage design, with no change and no spec approval; task name, backlog task and the designer worker are kept; and the tool's reply names the designer's session id and the plan file's path
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a confirmed switch to Plan makes the task a Plan and keeps its designer"`

#### Scenario: The user confirms a switch to Spec

- **WHEN** a lead in a Plan task in stage design, with a plan file written, a recorded designer worker and backlog task `TASK-9`, calls `switch_task_kind` with kind `spec` and reason "It changes the sidebar", and the fake `confirm` answers yes
- **THEN** `confirm` was called once with the title "Switch this task to a Spec?", a message containing "It changes the sidebar", and options carrying an `AbortSignal`
- **AND** the task state reads as Spec, stage design, with no change and no plan approval; task name, `TASK-9` and the designer worker are kept; the plan file is byte for byte unchanged; and the tool's reply names the designer's session id and says to pass a change name with `set_stage`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a confirmed switch to Spec makes the task a Spec, keeps its designer and leaves the plan file"`

#### Scenario: The user declines a switch to Plan

- **WHEN** a lead in a Spec task in stage design with change `greeting` asks to switch to `plan` and the fake `confirm` answers no
- **THEN** the task state file is byte for byte unchanged, the reply says the task stays a Spec and not to ask again unless the user asks, and `check_gate` with stage build still reports on the OpenSpec change `greeting`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a declined switch to Plan leaves the task a working Spec"`

#### Scenario: The user declines a switch to Spec

- **WHEN** a lead in a Plan task in stage design with a valid plan file asks to switch to `spec` and the fake `confirm` answers no
- **THEN** the task state file is byte for byte unchanged, the reply says the task stays a Plan and not to ask again unless the user asks, and `check_gate` with stage build passes on the plan without any `openspec` command run
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a declined switch to Spec leaves the task a working Plan"`

#### Scenario: Switches that are refused without a card

- **WHEN** `switch_task_kind` is called: with kind `plan` by a lead in a Spec task in stage build; with kind `spec` by a lead in a Plan task in stage build; by a designer worker in stage design; by a lead with no UI in stage design; with kind `plan` in a Plan task; with kind `spec` in a Spec task; and with kind `banana`
- **THEN** `confirm` is never called and the task state is unchanged each time, and the replies say respectively: the design is already approved (twice), only the lead may ask, the switch needs the user's confirmation in the app, the task is already a Plan, the task is already a Spec, and the kind must be `spec` or `plan`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "switches past design, by a worker, without a UI, to the current kind or to an unknown kind are refused without a card"`

#### Scenario: set_stage cannot set the kind

- **WHEN** a lead in a Spec task calls `set_stage` with stage design, a task name and an extra parameter `kind: "plan"`, and a lead in a Plan task does the same with `kind: "spec"`
- **THEN** both tasks move to design and keep their kind
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "set_stage ignores a kind parameter"`

### Requirement: A task switched in design reaches build

A task in discuss or design SHALL be able to switch kind in either direction and pass to build with its existing designer. In a Plan task `set_stage` SHALL refuse a `change` parameter and SHALL NOT require a change. In a Spec task the change is given through `set_stage` as before. After a switch to Spec the plugin SHALL leave the plan file on disk and no gate or prompt SHALL use it.

#### Scenario: A design-stage Spec task switches to Plan and is approved

- **WHEN** a lead in a Spec task in stage design, with change `greeting`, a draft at `openspec/changes/greeting/` and a recorded designer, switches to Plan with the card confirmed; then calls `set_stage` with stage build and `change: "greeting"`; then the draft folder is deleted and a valid plan file written; then `set_stage` is called with stage build, the gate model passes and the approval card is confirmed
- **THEN** the call with `change` is refused, says a Plan task has no OpenSpec change, and leaves the state unchanged
- **AND** the last call moves the task to build with kind Plan and a stored plan approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a design-stage Spec task with a draft change switches to Plan and reaches build"`

#### Scenario: A design-stage Plan task switches to Spec and is approved

- **WHEN** a lead in a Plan task in stage design, with a valid plan file and a recorded designer, switches to Spec with the card confirmed; then calls `set_stage` with stage build and no change; then calls `set_stage` with stage design and `change: "greeting"`; then a valid change is written at `openspec/changes/greeting/` (fake `openspec` passes); then `set_stage` is called with stage build, the gate model passes and the approval card is confirmed
- **THEN** the first build call is refused and asks for a change name; the design call records change `greeting`
- **AND** the last call moves the task to build with kind Spec, change `greeting` and a stored spec approval; the approval card's tabs come from the change, and neither the gate model's prompt nor the card holds the plan file's text
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a design-stage Plan task with a plan written switches to Spec and reaches build with a change"`

### Requirement: Threads that started before the switch follow the new kind

Every hook of the lifecycle SHALL read the kind from the task state when it runs, so a thread whose session started before a switch, or before the plugin knew about kinds, follows the current kind on its next run and its next tool call.

#### Scenario: A designer started on a Spec writes the plan after the switch

- **WHEN** a designer session whose role was saved in its session entries runs `before_agent_start` and writes the plan file while the task is a Spec, then the task state is switched to Plan by another session, and the designer runs `before_agent_start` and writes the plan file again
- **THEN** the first prompt has `- Kind: Spec` and the first write is blocked; the second prompt has `- Kind: Plan` and the plan file path, and the second write is not blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a designer that started before a switch to Plan follows the Plan on its next run"`

#### Scenario: A designer started on a Plan follows Spec rules after the switch

- **WHEN** a designer session whose role was saved in its session entries runs `before_agent_start` and writes the plan file while the task is a Plan, then the task state is switched to Spec with change `greeting` by another session, and the designer runs `before_agent_start`, writes the plan file again and writes `openspec/changes/greeting/proposal.md`
- **THEN** the first prompt has `- Kind: Plan` and the first write is not blocked; the second prompt has `- Kind: Spec` and `- OpenSpec change: openspec/changes/greeting/` and no `Plan file` line; the second plan write is blocked and the proposal write is not
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a designer that started before a switch to Spec follows the Spec on its next run"`
