# Spec Delta

## MODIFIED Requirements

### Requirement: The kind is shown to agents and to the user

The task state given to every role SHALL name the kind. For a Plan task it SHALL name the plan file's absolute path and SHALL NOT name an OpenSpec change. For a Spec task it SHALL name the OpenSpec change as before and no plan file. The lifecycle's first message in a thread SHALL name the kind.

#### Scenario: Task state and first message for each kind

- **WHEN** `before_agent_start` runs for the first run of a lead in a Plan task in stage design, and of a lead in a Spec task with change `greeting`
- **THEN** the Plan task's system prompt contains `- Kind: Plan` and a line `- Plan file: ` followed by the absolute path of the plan file in the lifecycle's task folder, and no `OpenSpec change` line, and its lifecycle message contains `kind Plan`
- **AND** the Spec task's system prompt contains `- Kind: Spec` and `- OpenSpec change: openspec/changes/greeting/` and no `Plan file` line, and its lifecycle message contains `kind Spec`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-kind.test.ts "the task state and the first lifecycle message name the kind"`
