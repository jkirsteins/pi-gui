## MODIFIED Requirements

### Requirement: The kind is shown to agents and to the user

The task state given to every role SHALL name the kind. For a Plan task it SHALL name the plan file's absolute path and SHALL NOT name an OpenSpec change. For a Spec task it SHALL name the OpenSpec change as before and no plan file. The lifecycle's first message in a thread SHALL name the kind.

#### Scenario: Task state and first message for each kind

- **WHEN** `before_agent_start` runs for the first run of a lead in a Plan task in stage design, and of a lead in a Spec task with change `greeting`
- **THEN** the Plan task's Task state message contains `- Kind: Plan` and a line `- Plan file: ` followed by the absolute path of the plan file in the lifecycle's task folder, and no `OpenSpec change` line, and its lifecycle message contains `kind Plan`
- **AND** the Spec task's Task state message contains `- Kind: Spec` and `- OpenSpec change: openspec/changes/greeting/` and no `Plan file` line, and its lifecycle message contains `kind Spec`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-kind.test.ts "the task state and the first lifecycle message name the kind"`

### Requirement: Threads that started before a switch follow the new kind

Every hook of the lifecycle SHALL read the kind from the task state when it runs, so a thread whose session started before a switch, or before the plugin knew about kinds, follows the current kind on its next run and its next tool call.

#### Scenario: A designer follows a switch in each direction

- **WHEN** a designer session whose role was saved in its session entries runs `before_agent_start` and writes the plan file while the task is a Spec; the task is then switched to Plan by another session and the designer runs and writes the plan file again; the task is then switched to Spec with change `greeting` and the designer runs, writes the plan file and writes `openspec/changes/greeting/proposal.md`
- **THEN** the Task state messages of the three runs show `- Kind: Spec`, then `- Kind: Plan` with the plan file path, then `- Kind: Spec` with `- OpenSpec change: openspec/changes/greeting/` and no `Plan file` line
- **AND** the plan file writes are blocked, allowed, then blocked, and the proposal write is allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts "a designer that started before a switch follows the new kind on its next run"`
