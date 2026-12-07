## Purpose

Defines what a Plan task's plan must contain and what must hold before its build starts and before its pull request is marked ready, so a Plan task is held to runnable checks just like a Spec task.

## ADDED Requirements

### Requirement: The plan names runnable checks

Before a Plan task enters build, the system SHALL require the plan file (`plan.md` in the task folder) to exist and to have a `## Checks` section with at least one check line `- **Verified by:** \`<command>\``. Every list item in that section SHALL be a check line. Each failure SHALL name the plan file, and the line where it has one.

#### Scenario: Missing plan

- **WHEN** the plan design gate runs in a worktree with no plan file
- **THEN** it fails with one failure that names the plan file's path relative to the worktree
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/plan.test.ts "the plan gate fails when there is no plan file"`

#### Scenario: No checks

- **WHEN** the plan has no `## Checks` heading, and when it has the heading with no check line under it
- **THEN** the gate fails each time and says the plan has no checks
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/plan.test.ts "the plan gate fails when the plan has no checks"`

#### Scenario: A list item that is not a check

- **WHEN** the Checks section holds two check lines and, on line 14, the item `- run the suite by hand and look at it`
- **THEN** the gate fails with one failure that names line 14 and asks for a `**Verified by:**` line
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/plan.test.ts "the plan gate fails on a list item in Checks that is not a check, naming its line"`

#### Scenario: A complete plan passes without OpenSpec

- **WHEN** the plan has a goal, steps, out of scope and a Checks section with two check lines, and nothing under `openspec/` is uncommitted
- **THEN** the gate passes, and it ran no `openspec` command
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/plan.test.ts "a plan with checks passes the plan gate without running openspec"`

### Requirement: A Plan task leaves openspec/ alone before build

Before a Plan task enters build, the system SHALL fail the gate when `git status` shows uncommitted files under `openspec/`, naming them, so an abandoned OpenSpec draft is not committed with the work.

#### Scenario: An abandoned draft blocks the gate

- **WHEN** the plan is complete and `git status --porcelain --untracked-files=all -- openspec` lists `openspec/changes/greeting/proposal.md`
- **THEN** the gate fails, names `openspec/changes/greeting/proposal.md`, and says a Plan task has no OpenSpec change
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/plan.test.ts "uncommitted files under openspec fail the plan gate"`

### Requirement: Independent check of the plan

The system SHALL put the plan to a fresh model with a fixed checklist for plans, and SHALL treat anything other than a clear passing verdict as a failure. The checklist SHALL NOT ask whether the work should be a Spec instead.

#### Scenario: The plan checklist

- **WHEN** the gate prompt for a plan is built from a plan file
- **THEN** it holds the plan's text and asks whether each check could fail if the goal were not reached, whether each check runs without a human, whether the plan states its goal, steps and what is out of scope, whether every part of the goal is covered by a check, and whether any assumption is left untested
- **AND** none of its checklist items contains the words "Spec", "behaviour" or "behavior"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "the plan checklist asks for failing, unattended checks that cover the goal and never asks for a Spec"`

### Requirement: The user approves the plan

When a Plan task moves to build and its gate and independent check pass, the system SHALL ask the user on a confirm card titled "Approve plan: <task name>". Its message SHALL show the plan's Goal section and every check command. Its only tab SHALL be "Plan", holding the whole plan file. Only a confirmed card SHALL move the task to build.

#### Scenario: Plan summary and tab

- **WHEN** the approval summary and tabs are built from a plan with a Goal section, a Steps section and two checks
- **THEN** the summary shows the Goal section, both check commands as code, and the plan file's path, and leaves out the Steps section
- **AND** there is exactly one tab, labelled "Plan", holding the plan file uncut
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the plan approval shows the goal and every check, with the whole plan as its tab"`

#### Scenario: Moving a Plan task to build asks with the plan

- **WHEN** a lead in a Plan task in stage design, with a valid plan and the gate model passing, calls `set_stage` with stage build, once with the card declined and once confirmed
- **THEN** both times `confirm` was called with the title "Approve plan: <task name>", the plan summary as message and the plan tab in its options, and the gate model's prompt held the plan's text
- **AND** after the decline the stage is design; after the confirm it is build and the state holds the plan's fingerprint
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-plan-approval.test.ts "set_stage asks to approve the plan and moves to build only when confirmed"`

### Requirement: The approved plan is pinned

The system SHALL refuse to leave the build stage of a Plan task when the plan file no longer matches the fingerprint the user approved. Edits that only change whitespace SHALL NOT affect the fingerprint. Going back to discuss or design SHALL drop the approval.

#### Scenario: A plan edited after approval

- **WHEN** after approval one check command in the plan is changed, and separately the plan only gets extra blank lines and trailing spaces
- **THEN** the build gate fails for the first and says the plan changed after approval, and the fingerprint is unchanged for the second
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/plan.test.ts "the plan fingerprint catches wording changes and ignores whitespace"`

#### Scenario: Going back to design drops the plan approval

- **WHEN** a lead in a Plan task in stage build with a stored plan approval calls `set_stage` with stage design
- **THEN** the state no longer holds the plan approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-plan-approval.test.ts "going back to design drops the plan approval"`

### Requirement: Every plan check passes when run again

Before a Plan task's pull request stage, the system SHALL re-run every check of the plan and SHALL refuse when any fails, naming the check's command and line and showing its output. It SHALL also refuse when work is not pushed, as for a Spec task, or when the plan file is missing or has no checks. A command shared by several checks SHALL run once.

#### Scenario: All plan checks pass

- **WHEN** everything is pushed and both plan checks exit zero
- **THEN** the plan build gate passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/plan.test.ts "the plan build gate passes when everything is pushed and every check passes"`

#### Scenario: A failing plan check

- **WHEN** everything is pushed and the second check exits 1 printing "2 tests failed"
- **THEN** the gate fails, names the second check's command and line, and shows "2 tests failed"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/plan.test.ts "the plan build gate fails on the check that fails and shows its output"`

#### Scenario: Unpushed work, missing plan, shared command

- **WHEN** the plan build gate runs with an uncommitted file, then with no plan file, then with two checks naming the same command
- **THEN** the first fails and says there are uncommitted changes, the second fails and names the plan file, and in the third the command runs once
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/plan.test.ts "the plan build gate needs pushed work and a plan, and runs a shared check once"`

### Requirement: The scope check compares the diff with the plan

When a Plan task moves to the pull request stage, the independent scope check SHALL be given the plan file and the diff summary, and no OpenSpec proposal.

#### Scenario: Scope check input in a Plan task

- **WHEN** a lead in a pushed Plan task in stage build, whose plan checks pass and whose pull request is open (fake `gh`), calls `set_stage` with stage pr and the gate model records its prompts
- **THEN** the scope prompt contains the plan's text and the `git diff --stat` output and does not contain `proposal.md`, and the stage is pr
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-plan-approval.test.ts "the pr gate of a Plan task checks the diff against the plan"`
