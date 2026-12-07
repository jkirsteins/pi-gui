## ADDED Requirements

### Requirement: The shared rules describe both kinds of task

The rules shown to every role (`plugins/lifecycle/prompts/always.md`) SHALL say that the contract depends on the task's kind shown under Task state: an OpenSpec change in a Spec task, the plan file in a Plan task. They SHALL say that every scenario and every plan check carries a "Verified by" line, and that in a Plan task the designer also edits the plan file.

#### Scenario: Shared rules for Spec and Plan

- **WHEN** `plugins/lifecycle/prompts/always.md` is read
- **THEN** rule 1 contains "Spec task", "OpenSpec change", "Plan task", "plan file" and "Task state"; rule 2 mentions the checks of a plan; rule 4 still says "The designer edits only files under `openspec/`" and adds "in a Plan task also the plan file"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the shared rules describe the Spec and Plan contracts"`

### Requirement: The lead knows when Plan fits and respects the user's choice

The lead's instructions SHALL have a section "Task kind" that says Plan fits work that changes no product behaviour other work should know about, such as fixing failing tests, speeding up suites and refactors; that the lead never pushes back on a Plan the user chose; and how to ask for a switch in either direction with `switch_task_kind`. After a switch to Spec it SHALL tell the lead to give a change name with `set_stage` at the current stage.

#### Scenario: Task kind section

- **WHEN** the "Task kind" section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it contains "changes no product behaviour", "fixing failing tests", "Never push back on a Plan the user chose", "`switch_task_kind`", `kind: "plan"`, `kind: "spec"`, "discuss or design", "do not ask again", and "`change`" in a line that also contains "`set_stage`" and "current stage"; it says to send the switch to the existing designer and not to start a second designer; and it does not contain `switch_to_plan`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead knows when Plan fits, never pushes back on it, and how to switch"`

### Requirement: The lead runs a Plan task without OpenSpec

The lead's instructions SHALL say that a Plan task has no change name when leaving discuss, that its pull request description holds the whole plan because the task folder is never committed, and that it has no archive step before the pull request is marked ready.

#### Scenario: Plan steps in Discuss, PR and Review

- **WHEN** the lead's Discuss, PR and Review sections are read
- **THEN** Discuss says "A Plan task has no change name"; PR says that in a Plan task the description holds the whole plan and the task folder is never committed; Review says "In a Plan task there is no change to archive" in a line that also contains `gh pr ready`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead runs a Plan task without a change name or an archive step"`

### Requirement: The designer writes the plan in a Plan task

The designer's instructions SHALL tell it, in a Plan task, to write no OpenSpec change but the plan file named under Task state, with Goal, Steps, Out of scope and Checks sections and only check lines in Checks; not to argue for a Spec; and after a switch to Plan to fold its draft into the plan and delete the draft change folder. After a switch to Spec they SHALL tell it to write the OpenSpec change named under Task state, using the old plan only as input, and to leave the plan file alone.

#### Scenario: Designer plan instructions

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it contains "In a Plan task", "## Goal", "## Steps", "## Out of scope", "## Checks", "do not argue for a Spec" and "delete the draft", and it still contains `openspec new change`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer writes the plan file in a Plan task and drops the draft after a switch"`

#### Scenario: Designer instructions after a switch to Spec

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** a line contains "After a switch to Spec", "OpenSpec change named under Task state", "only as input" and "leave the plan file"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer writes the OpenSpec change after a switch to Spec and leaves the plan file"`

### Requirement: The implementer works from the plan in a Plan task

The implementer's instructions SHALL tell it, in a Plan task, to treat the plan's checks as its acceptance criteria, never to edit the plan file, and to copy the whole plan into the pull request description.

#### Scenario: Implementer plan instructions

- **WHEN** `plugins/lifecycle/prompts/implementer.md` is read
- **THEN** it contains "In a Plan task", "Do not edit the plan file" and "whole plan"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the implementer works from the plan and copies it into the pull request"`

### Requirement: The reviewer reviews a Plan task against its plan

The reviewer's instructions SHALL tell it, in a Plan task, to judge each check of the plan against the plan's goal, with a check that cannot fail or tests less than the goal being BLOCKING, and SHALL say that "this should have been a Spec" is not a finding.

#### Scenario: Reviewer plan instructions

- **WHEN** `plugins/lifecycle/prompts/reviewer.md` is read
- **THEN** a line of its first pass starts with "- In a Plan task, judge each check" and contains "against the plan's goal" and "BLOCKING", and the file contains "should have been a Spec is not a finding"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer judges a plan's checks against its goal"`

### Requirement: The babysitter and the backlog do not assume an OpenSpec change

The babysitter's instructions SHALL name the task's checks (the scenarios' commands in a Spec task, the plan's Checks in a Plan task) instead of the change's checks. The backlog instructions SHALL NOT say that picking up a backlog task means starting an OpenSpec change.

#### Scenario: Babysitter and backlog wording

- **WHEN** `plugins/lifecycle/prompts/babysitter.md` and `plugins/lifecycle/prompts/backlog.md` are read
- **THEN** the babysitter's text contains "plan's Checks" and does not contain "the change's"; the backlog text does not contain "means starting its OpenSpec change" and mentions a Plan task
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter and the backlog instructions cover Plan tasks"`
