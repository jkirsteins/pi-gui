# task-kind Specification

## Purpose

Gives every task a kind, Spec or Plan, so work that changes no product behaviour can run the lifecycle like an agent plan mode, against a plan instead of an OpenSpec change. Only the user chooses or changes the kind.

## Requirements

### Requirement: A task has a kind

The system SHALL keep a task's kind in its task state. The kind SHALL be Plan when the state says `plan`, and Spec otherwise, including for state written before kinds existed.

#### Scenario: Kind round-trips and defaults to Spec

- **WHEN** task state is written with kind `plan` and read back, and state files are read that have no kind, and the kind `"banana"`
- **THEN** the first reads as Plan, and the other two read as Spec
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a task's kind is saved and read back, and anything but plan reads as Spec"`

### Requirement: A new task takes its kind from the thread's start flag

The lifecycle SHALL register the string extension flag `pi-gui-task-kind`. When a lead thread creates its task's state, the kind SHALL be Plan if the flag is `plan` and Spec otherwise. The flag SHALL NOT change the kind of a task whose state already exists.

#### Scenario: The flag sets the kind of a new task

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree of a repository with `openspec/config.yaml` and no task state, and a plain first message arrives: once with the flag `pi-gui-task-kind` set to `plan`, once set to `spec`, and once not set
- **THEN** the task state is written with stage discuss each time, and reads as Plan the first time and as Spec the other two
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-kind.test.ts "the plan flag makes a new task a Plan, anything else a Spec"`

#### Scenario: The flag does not change an existing task

- **WHEN** a task worktree already has task state of kind Spec in stage design, and a lead whose flag `pi-gui-task-kind` is `plan` receives a message
- **THEN** the task state is unchanged and still reads as Spec
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-kind.test.ts "the plan flag does not change a task that already exists"`

### Requirement: The kind is shown to agents and to the user

The task state given to every role SHALL name the kind. For a Plan task it SHALL name the plan file's absolute path and SHALL NOT name an OpenSpec change. For a Spec task it SHALL name the OpenSpec change as before and no plan file. The lifecycle's first message in a thread SHALL name the kind.

#### Scenario: Task state and first message for each kind

- **WHEN** `before_agent_start` runs for the first run of a lead in a Plan task in stage design, and of a lead in a Spec task with change `greeting`
- **THEN** the Plan task's Task state message contains `- Kind: Plan` and a line `- Plan file: ` followed by the absolute path of the plan file in the lifecycle's task folder, and no `OpenSpec change` line, and its lifecycle message contains `kind Plan`
- **AND** the Spec task's Task state message contains `- Kind: Spec` and `- OpenSpec change: openspec/changes/greeting/` and no `Plan file` line, and its lifecycle message contains `kind Spec`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-kind.test.ts "the task state and the first lifecycle message name the kind"`

### Requirement: Only the user switches a task's kind

The lifecycle SHALL give the lead a tool `switch_task_kind` with a required `kind` (`spec` or `plan`) and a required `reason`. It SHALL ask the user on a confirm card titled "Switch this task to a Plan?" or "Switch this task to a Spec?", whose message holds the reason. Only a confirmed card SHALL change the kind.

#### Scenario: The user confirms a switch to Plan

- **WHEN** a lead in a Spec task in stage design, with change `greeting`, a spec approval and a recorded designer worker, calls `switch_task_kind` with kind `plan` and reason "Only test fixes", and the fake `confirm` answers yes
- **THEN** `confirm` was called once with the title "Switch this task to a Plan?", a message containing "Only test fixes", and options carrying an `AbortSignal`
- **AND** the task state reads as Plan, stage design, with no change and no spec approval; task name, backlog task and the designer worker are kept; and the tool's reply names the designer's session id and the plan file's path
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a confirmed switch to Plan makes the task a Plan and keeps its designer"`

#### Scenario: The user confirms a switch to Spec

- **WHEN** a lead in a Plan task in stage design, with a plan file written, a recorded designer worker and backlog task `TASK-9`, calls `switch_task_kind` with kind `spec` and reason "It changes the sidebar", and the fake `confirm` answers yes
- **THEN** `confirm` was called once with the title "Switch this task to a Spec?", a message containing "It changes the sidebar", and options carrying an `AbortSignal`
- **AND** the task state reads as Spec, stage design, with no change; task name, `TASK-9` and the designer worker are kept; the plan file is byte for byte unchanged; and the tool's reply names the designer's session id and says to pass a change name with `set_stage`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a confirmed switch to Spec makes the task a Spec, keeps its designer and leaves the plan file"`

#### Scenario: The user declines a switch

- **WHEN** a lead in a Spec task in stage design with change `greeting` asks to switch to `plan`, and a lead in a Plan task in stage design with a plan file asks to switch to `spec`, and the fake `confirm` answers no both times
- **THEN** both task state files are byte for byte unchanged, and each reply says the task keeps its kind and not to ask again unless the user asks
- **AND** `check_gate` with stage build still reports on the OpenSpec change `greeting` for the first, and passes on the plan for the second
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a declined switch leaves the task working as the kind it was"`

#### Scenario: Switches that are refused without a card

- **WHEN** `switch_task_kind` is called: with kind `plan` by a lead in a Spec task in stage build; with kind `spec` by a lead in a Plan task in stage build; by a designer worker in stage design; by a lead with no UI in stage design; with kind `plan` in a Plan task; with kind `spec` in a Spec task; and with kind `banana`
- **THEN** `confirm` is never called and the task state is unchanged each time, and the replies say respectively: the design is already approved (twice), only the lead may ask, the switch needs the user's confirmation in the app, the task is already a Plan, the task is already a Spec, and the kind must be `spec` or `plan`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "switches past design, by a worker, without a UI, to the current kind or to an unknown kind are refused without a card"`

#### Scenario: set_stage cannot set the kind

- **WHEN** a lead in a Spec task calls `set_stage` with stage design, a task name and an extra parameter `kind: "plan"`, and a lead in a Plan task does the same with `kind: "spec"`
- **THEN** both tasks move to design and keep their kind
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "set_stage ignores a kind parameter"`

### Requirement: A task switched in design reaches build

A task in discuss or design SHALL be able to switch kind in either direction and pass to build with its existing designer. In a Plan task `set_stage` SHALL refuse a `change` parameter and SHALL NOT require a change. In a Spec task the change is given through `set_stage` as before. A left-over OpenSpec draft in a Plan task, or a left-over plan file in a Spec task, SHALL NOT block any gate, and a Spec task's gates, approval card and prompts SHALL NOT use the plan file.

#### Scenario: A design-stage Spec task with a draft switches to Plan and reaches build

- **WHEN** a lead in a Spec task in stage design, with change `greeting`, an uncommitted draft at `openspec/changes/greeting/` and a recorded designer, switches to Plan with the card confirmed; then calls `set_stage` with stage build and `change: "greeting"`; then a plan file is written while the draft stays; then `set_stage` is called with stage build and the approval card is confirmed
- **THEN** the call with `change` is refused, says a Plan task has no OpenSpec change, and leaves the state unchanged
- **AND** the last call moves the task to build with kind Plan
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a design-stage Spec task with a draft change switches to Plan and reaches build"`

#### Scenario: A design-stage Plan task with a plan switches to Spec and reaches build

- **WHEN** a lead in a Plan task in stage design, with a plan file and a recorded designer, switches to Spec with the card confirmed; then calls `set_stage` with stage build and no change; then calls `set_stage` with stage design and `change: "greeting"`; then a valid change is written at `openspec/changes/greeting/` (fake `openspec` passes) while the plan file stays; then `set_stage` is called with stage build, the gate model passes and the approval card is confirmed
- **THEN** the first build call is refused and asks for a change name; the design call records change `greeting`
- **AND** the last call moves the task to build with kind Spec, change `greeting` and a stored spec approval, and neither the gate model's prompt nor the approval card holds the plan file's text
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a design-stage Plan task with a plan written switches to Spec and reaches build with a change"`

### Requirement: Threads that started before a switch follow the new kind

Every hook of the lifecycle SHALL read the kind from the task state when it runs, so a thread whose session started before a switch, or before the plugin knew about kinds, follows the current kind on its next run and its next tool call.

#### Scenario: A designer follows a switch in each direction

- **WHEN** a designer session whose role was saved in its session entries runs `before_agent_start` and writes the plan file while the task is a Spec; the task is then switched to Plan by another session and the designer runs and writes the plan file again; the task is then switched to Spec with change `greeting` and the designer runs, writes the plan file and writes `openspec/changes/greeting/proposal.md`
- **THEN** the Task state messages of the three runs show `- Kind: Spec`, then `- Kind: Plan` with the plan file path, then `- Kind: Spec` with `- OpenSpec change: openspec/changes/greeting/` and no `Plan file` line
- **AND** the plan file writes are blocked, allowed, then blocked, and the proposal write is allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a designer that started before a switch follows the new kind on its next run"`
