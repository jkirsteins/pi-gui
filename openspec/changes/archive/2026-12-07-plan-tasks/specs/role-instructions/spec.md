## ADDED Requirements

### Requirement: The shared rules describe both kinds of task

The rules shown to every role (`plugins/lifecycle/prompts/always.md`) SHALL say that the contract depends on the task's kind shown under Task state: an OpenSpec change in a Spec task, the plan file in a Plan task. They SHALL say that in a Plan task the designer edits the plan file.

#### Scenario: Shared rules for Spec and Plan

- **WHEN** `plugins/lifecycle/prompts/always.md` is read
- **THEN** rule 1 contains "Spec task", "OpenSpec change", "Plan task", "plan file" and "Task state"; rule 4 still says "The designer edits only files under `openspec/`" and adds "in a Plan task the plan file"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the shared rules describe the Spec and Plan contracts"`

### Requirement: The lead knows when Plan fits and respects the user's choice

The lead's instructions SHALL have a section "Task kind" that says Plan fits work that changes no product behaviour other work should know about, such as fixing failing tests, speeding up suites and refactors; that the lead never pushes back on a Plan the user chose; and how to ask for a switch in either direction with `switch_task_kind`. After a switch to Spec it SHALL tell the lead to give a change name with `set_stage` at the current stage.

#### Scenario: Task kind section

- **WHEN** the "Task kind" section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it contains "changes no product behaviour", "fixing failing tests", "Never push back on a Plan the user chose", "`switch_task_kind`", `kind: "plan"`, `kind: "spec"`, "discuss or design", "do not ask again", and "`change`" in a line that also contains "`set_stage`" and "current stage"; and it says to send the switch to the existing designer and not to start a second designer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead knows when Plan fits, never pushes back on it, and how to switch"`

### Requirement: The lead runs a Plan task like a plan mode

The lead's instructions SHALL describe a Plan task in one paragraph as a plan mode (the designer explores read-only and writes a plan, the user approves it on a card, then it is built), and SHALL say that a Plan task has no change name when leaving discuss, that its approval card shows the whole plan, that its PR gate checks only that the work is pushed, that the pull request description holds the whole plan, and that it has no archive step.

#### Scenario: Plan steps in the lead's instructions

- **WHEN** the lead's Task kind, Discuss, Design, PR and Review sections are read
- **THEN** the Task kind section contains "read-only" and "approves"; Discuss says "A Plan task has no change name"; Design says that in a Plan task the card shows the whole plan; PR says that in a Plan task the gate checks only that the work is pushed and that the description holds the whole plan; Review says "In a Plan task there is no change to archive" in a line that also contains `gh pr ready`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead runs a Plan task without a change name, checks or an archive step"`

### Requirement: The designer writes the plan in a Plan task

The designer's instructions SHALL tell it, in a Plan task, to work like a plan mode: explore read-only and write only the plan file; ask the lead only what the repository cannot answer; write a decision-complete plan in a suggested shape; not ask whether to proceed; not argue for a Spec; and delete a draft change after a switch to Plan. After a switch to Spec it writes the OpenSpec change, using the plan only as input.

#### Scenario: Designer instructions for both kinds

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it contains "In a Plan task", "read-only", "plan file named under Task state", "planning the work", "Never ask what the repository can answer", "decision complete", "Context", "Approach", "Key changes", "Verification", "Assumptions", "approval card", "do not argue for a Spec" and "delete the draft", and it still contains `openspec new change`
- **AND** a line contains "After a switch to Spec", "OpenSpec change named under Task state", "only as input" and "leave the plan file"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer writes the plan in a Plan task and the change after a switch to Spec"`

### Requirement: The implementer follows the plan in a Plan task

The implementer's instructions SHALL tell it, in a Plan task, to follow the plan, to run the repository's checks as always, and to put the whole plan into the pull request description.

#### Scenario: Implementer plan instructions

- **WHEN** `plugins/lifecycle/prompts/implementer.md` is read
- **THEN** it contains "In a Plan task", "follow the plan" and "whole plan"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the implementer follows the plan and puts it in the pull request"`

### Requirement: The reviewer reviews a Plan task against its plan

The reviewer's instructions SHALL tell it, in a Plan task, to review the diff against the plan, and SHALL say that "this should have been a Spec" is not a finding.

#### Scenario: Reviewer plan instructions

- **WHEN** `plugins/lifecycle/prompts/reviewer.md` is read
- **THEN** a line of its first pass starts with "- In a Plan task, review the diff against the plan", and the file contains "should have been a Spec is not a finding"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer reviews a Plan task against its plan"`

### Requirement: The babysitter and the backlog do not assume an OpenSpec change

The babysitter's instructions SHALL tell it to re-run, after a push, the scenarios' checks in a Spec task and the repository's checks in a Plan task. The backlog instructions SHALL NOT say that picking up a backlog task means starting an OpenSpec change.

#### Scenario: Babysitter and backlog wording

- **WHEN** `plugins/lifecycle/prompts/babysitter.md` and `plugins/lifecycle/prompts/backlog.md` are read
- **THEN** the babysitter's text contains "In a Plan task" and does not contain "the change's"; the backlog text does not contain "means starting its OpenSpec change" and mentions a Plan task
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter and the backlog instructions cover Plan tasks"`
