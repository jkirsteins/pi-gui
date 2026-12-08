# role-instructions Specification

## Purpose

TBD - created by archiving change drop-verifier-role. Update Purpose after archive.

## Requirements

### Requirement: The PR gate is the only re-run of the checks in build

The lead's instructions SHALL tell the lead, when the implementer reports that its scenarios pass, to call `set_stage` with `stage: "pr"` next, and to send a failing gate's output back to the implementer. They SHALL NOT tell the lead to start a verifier, to call `check_gate` for `pr` before `set_stage`, or to re-run the scenario checks itself.

#### Scenario: The implementer's report goes straight to the PR gate

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** the Build section says that after the implementer reports, the next step is `set_stage` with `stage: "pr"`, and that a failing gate goes back to the implementer with its output
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead goes from the implementer's report straight to set_stage pr"`

#### Scenario: The lead does not run the checks twice

- **WHEN** the lead's instructions are read
- **THEN** they say not to call `check_gate` for `pr` before `set_stage`, and not to re-run the scenario checks, because `set_stage` runs them
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead does not run check_gate for pr or re-run the checks before set_stage pr"`

### Requirement: No instructions mention a verifier

No role's instructions SHALL mention a verifier, and the plugin SHALL have no verifier prompt file.

#### Scenario: No verifier anywhere in the prompts

- **WHEN** every file in `plugins/lifecycle/prompts/` is read
- **THEN** none contains the word "verifier" in any letter case, and `plugins/lifecycle/prompts/verifier.md` does not exist
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "no prompt mentions a verifier and there is no verifier prompt"`

### Requirement: The reviewer judges the tests once

The reviewer's instructions SHALL make its one full review also judge, for each scenario of the change, whether the test or command in its "Verified by" line really proves the scenario. A check that cannot fail, or that tests something weaker than the scenario's WHEN and THEN, SHALL be a BLOCKING finding. The instructions SHALL tell the reviewer not to re-run the change's checks, and to run a test only to reproduce a finding.

#### Scenario: A weak test is a blocking finding

- **WHEN** the reviewer's instructions (`plugins/lifecycle/prompts/reviewer.md`) are read
- **THEN** the first pass includes judging each scenario's "Verified by" check against the scenario's WHEN and THEN, and a check that cannot fail or tests something weaker is listed as BLOCKING
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer judges each scenario's test and a weak test is blocking"`

#### Scenario: The reviewer does not re-run the checks

- **WHEN** the reviewer's instructions are read
- **THEN** they say the PR gate already ran the change's checks, that the reviewer does not re-run them, and that it runs a test only to reproduce a finding
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer does not re-run the change's checks except to reproduce a finding"`

### Requirement: The lead delegates the design and edits no files

The lead's instructions SHALL say that the lead never changes files, including through bash. Their Design section SHALL have the lead start one designer, give it every decision from discuss, and send gate failures and the user's rejections back to that same designer thread, and SHALL NOT have the lead write the change's files itself.

#### Scenario: The lead's instructions hand the design to a designer

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** they say the lead never changes files, including through bash; the Design section starts a designer with the `Role: designer` header, gives it the decisions from discuss, sends gate failures and rejections back to the same designer thread, and does not tell the lead to write the change's files
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead starts a designer and never edits files itself"`

### Requirement: The implementer does the lead's former file work

The lead's instructions SHALL tell the lead to have the implementer write the pull request description after the PR gate passes, and to have the implementer archive the change (`openspec archive <name> -y`) as the last commit of the pull request, push it and mark the pull request ready once no blocking review finding is open.

#### Scenario: PR description and archive go to the implementer

- **WHEN** the lead's instructions are read
- **THEN** the PR section has the implementer write the pull request description, and the Review section has the implementer run `openspec archive` as the last commit, push and run `gh pr ready`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead has the implementer write the PR description and archive the change"`

### Requirement: Designer instructions

The plugin SHALL have designer instructions (`plugins/lifecycle/prompts/designer.md`) that tell the designer to test assumptions in spikes, write the change with every scenario's check, keep to `openspec/` without committing, pass `check_gate` for build, and take questions to the lead instead of guessing.

#### Scenario: The designer's instructions cover its whole job

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it starts with `# Your role: designer` and covers spikes outside the worktree, the OpenSpec CLI, the "Verified by" line, editing only `openspec/`, not committing, `check_gate` for build, questions to the lead, and reporting with `send_message_to_thread`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer instructions cover spikes, verified-by lines, check_gate build and reporting to the lead"`

### Requirement: The shared rules say who edits what

The rules shown to every role (`plugins/lifecycle/prompts/always.md`) SHALL say that the lead edits no files and that the designer edits only `openspec/` in the worktree.

#### Scenario: Edit rules by role in the shared rules

- **WHEN** `plugins/lifecycle/prompts/always.md` is read
- **THEN** it says the lead edits no files and the designer edits only `openspec/`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the shared rules say the lead edits no files and the designer edits only the spec"`

### Requirement: The lead leaves archiving to the app

The lead's instructions for the Done stage SHALL tell it to report how the task ended (what was merged, what was found, or what was dropped) and SHALL NOT tell it to ask the user about archiving, to call `archive_child_threads`, or to tell the user to archive the lead thread from the sidebar. They SHALL say that the app offers the user to archive the task when the lead's turn ends.

#### Scenario: Done step without archive questions

- **WHEN** the lead's Done instructions are read
- **THEN** they do not mention `archive_child_threads`, archiving worker threads, or archiving from the sidebar, and they say the app offers to archive the task
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's Done step leaves archiving to the app"`

#### Scenario: Done step reports how the task ended

- **WHEN** the lead's Done instructions are read
- **THEN** they tell the lead to report what was merged, what was found and what was dropped: the section contains the words "merged", "found" and "dropped", and contains `[Merged]`, `[Done]` and `[Closed]` so each report is tied to its ending
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's Done step reports how the task ended"`

### Requirement: The implementer carries its work through

The implementer's instructions SHALL tell it to keep working until every scenario in its brief passes and is pushed, to stop early only when it cannot go on without the lead or before a risky step, and to report to the lead when it stops early. They SHALL tell it not to stop to confirm a plan or to ask a question it can answer itself.

#### Scenario: The implementer keeps working to the end

- **WHEN** the implementer's instructions (`plugins/lifecycle/prompts/implementer.md`) are read
- **THEN** they say to keep working until every scenario in the brief passes and is pushed, to stop early only when it cannot go on without the lead or before a risky step, and then to report to the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the implementer keeps working until its scenarios pass and stops early only to report to the lead"`

#### Scenario: The implementer does not stop to check in

- **WHEN** the implementer's instructions are read
- **THEN** they say not to stop to confirm a plan or to ask a question it can answer itself
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the implementer does not stop to confirm a plan or ask what it can answer itself"`

### Requirement: The lead chooses implementer effort by a rule

The lead's instructions SHALL give a rule for an implementer's effort: `medium` by default, `low` for mechanical work, `high` only after an earlier worker on the task failed a gate or stopped early because it skipped work, and `xhigh` only after a worker at `high` failed the same way. They SHALL tell the lead to ask the user, not raise effort, when a worker was wrong despite full context.

#### Scenario: Medium by default and low for mechanical work

- **WHEN** the Build section of the lead's instructions (`plugins/lifecycle/prompts/lead.md`) is read
- **THEN** it says the implementer's effort is `medium` by default, and `low` for mechanical work
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead starts implementers at medium and uses low for mechanical work"`

#### Scenario: High and xhigh only as escalation after skipped work

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says `high` is only for after an earlier worker failed a gate or stopped early because it skipped work, that `xhigh` is only for after a worker at `high` failed the same way, and it does not allow either for open design or difficulty up front
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead raises effort only after a worker skipped work"`

#### Scenario: Wrong despite full context goes to the user

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says that when a worker was wrong although it had full context, more effort will not help and the lead asks the user
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead asks the user instead of raising effort when a worker was wrong despite full context"`

#### Scenario: The old difficulty line is gone

- **WHEN** the lead's instructions are read
- **THEN** they no longer say "Choose the effort from the difficulty of the work"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead no longer chooses effort from difficulty alone"`

### Requirement: The lead writes a reason line for raised effort

The lead's instructions SHALL tell the lead that a brief with an effort above the role's default needs a second line `Reason: <text>` naming what the earlier worker skipped, and that the plugin refuses such a brief without it.

#### Scenario: The lead is told to add a Reason line

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says an effort above the role's default needs a `Reason:` line right after the header, and that a brief without it is refused
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead adds a Reason line when it raises effort"`

### Requirement: The babysitter never pushes to a finished pull request

The babysitter's instructions SHALL tell it to re-check the pull request's state immediately before every push, and to push nothing, stop its scheduled task and report to the lead if the pull request is merged or closed.

#### Scenario: Re-check before push

- **WHEN** the babysitter's instructions are read
- **THEN** they require a pull request state check immediately before every push, and say to push nothing and stop when it is merged or closed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter re-checks the pull request before every push"`

### Requirement: The babysitter targets its own thread as current

The babysitter's instructions SHALL tell it to create its wake-up with `session_id: "current"`.

#### Scenario: Wake-up target

- **WHEN** the babysitter's instructions are read
- **THEN** the step that creates the wake-up names `session_id: "current"` as the target
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter creates its wake-up with session_id current"`

### Requirement: The lead stops the babysitter before merging

The lead's Monitor instructions SHALL tell it, before running the merge, to stop the PR Babysitter with `stop_child_thread` unless it is idle.

#### Scenario: Merge steps

- **WHEN** the lead's Monitor instructions are read
- **THEN** a merge step that comes before `gh pr merge` says to stop the PR Babysitter with `stop_child_thread` unless it is idle
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead stops the babysitter before merging"`

### Requirement: The merge card is the user's go-ahead

The lead's Monitor instructions SHALL say that the app shows a merge card when the pull request is ready, that a `merge-approved` message counts as the user telling the lead to merge, and that the lead does not ask in prose whether to merge. The rule that the lead merges only on the user's word SHALL stay.

#### Scenario: Lead Monitor instructions

- **WHEN** the Monitor section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it mentions `merge-approved` as the user telling the lead to merge, tells the lead not to ask in prose whether to merge, and still says to merge only when the user says so
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead treats the merge card as the go-ahead and does not ask in prose"`

### Requirement: The lead starts each worker once

The lead's instructions SHALL tell it to start each worker role at most once per task and to send every later piece of work for a role (a failed gate, added scenarios, review fixes) to that role's existing thread with `send_message_to_thread`. They SHALL say workers are listed under Task state, a second thread for a role is refused, and an unknown (archived) worker may be replaced.

#### Scenario: Later work goes to the same worker

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** the Build section says the implementer is started once and later work for it goes to the same thread with `send_message_to_thread`, says workers are listed under Task state and a second thread for a role is refused, explains when a worker may be replaced, and does not contain "one implementer at a time"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead starts each worker role once and sends later work to the same thread"`

### Requirement: The babysitter does not start an implementer

The babysitter's instructions SHALL tell it to send a fix that changes behaviour to the lead with `send_message_to_thread`, so the lead hands it to the task's implementer. They SHALL NOT tell the babysitter to call `create_child_thread` or to write an implementer brief.

#### Scenario: Behaviour fixes go through the lead

- **WHEN** the babysitter's instructions (`plugins/lifecycle/prompts/babysitter.md`) are read
- **THEN** they say a behaviour-changing fix goes to the lead with `send_message_to_thread`, and they contain neither `create_child_thread` nor `Role: implementer`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter sends behaviour fixes to the lead and starts no implementer"`

### Requirement: The lead marks the pull request ready only after review

The lead's instructions SHALL keep the pull request a draft through the PR and review stages, and SHALL tell the lead to mark it ready with `gh pr ready` only after no blocking finding is open and the archive commit is pushed, right before it calls `set_stage` with monitor.

#### Scenario: Ready comes after review, not in the PR stage

- **WHEN** the lead's instructions are read
- **THEN** the PR section does not tell the lead to run `gh pr ready` and says the pull request stays a draft, and the Review section tells it to run `gh pr ready` after pushing the archive commit and before `set_stage` with monitor
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead marks the pull request ready only after review"`

### Requirement: The reviewer reviews one commit and only reports

The reviewer's instructions SHALL tell it to record the head commit it reviews at the top of the review log, to change no file other than the review log, and never to fix or rewrite code itself.

#### Scenario: Pinned commit and no edits

- **WHEN** the reviewer's instructions are read
- **THEN** they tell it to write the reviewed head commit SHA into the review log before its findings, and to edit no file except `.pi/task/review-log.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer pins the reviewed commit and edits nothing but the review log"`

### Requirement: The reviewer states how each blocking finding was shown

The reviewer's instructions SHALL require every BLOCKING finding to say whether its reproduction was run (with the command and its result) or only reasoned from the code.

#### Scenario: Run or reasoned

- **WHEN** the reviewer's instructions are read
- **THEN** they require each BLOCKING finding to state whether its reproduction was run, with the command and result, or reasoned
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer says whether each blocking reproduction was run or reasoned"`

### Requirement: The reviewer reports a fallback model

The reviewer's instructions SHALL tell it to say in its report to the lead when its thread shows that it runs on the fallback model, and the lead's instructions SHALL tell the lead to pass that on to the user.

#### Scenario: Fallback is reported up

- **WHEN** the reviewer's and the lead's instructions are read
- **THEN** the reviewer is told to name the fallback model in its report when its thread says it runs on it, and the lead is told to tell the user that the review ran on the fallback model
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a review on the fallback model is reported to the lead and the user"`

### Requirement: The lead picks how a task ends

The lead's instructions SHALL have a section "Ending without merging" that tells the lead to end with `outcome: "completed"` when the goal was reached with nothing to merge, and with `outcome: "closed"` (after `gh pr close` on an open pull request) when the user dropped the task or its proof of concept failed. The lead SHALL move to done without asking, never to get past a failing gate. Neither the lead's instructions nor `set_stage` SHALL mention a confirm step for ending a task.

#### Scenario: Ending instructions in the lead prompt and tool

- **WHEN** the lead's instructions and the `set_stage` tool registered by the lifecycle extension are read
- **THEN** the lead's instructions contain `outcome: "completed"`, `outcome: "closed"`, `gh pr close`, the phrase "without asking" and the phrase "never to get past a failing gate"
- **AND** the lead's "Ending without merging" and "Done" sections and the `set_stage` tool's description and its `outcome` and `reason` parameter descriptions do not contain the word "confirm" (any case)
- **AND** the `outcome` parameter's `enum` is exactly `["completed", "closed"]`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead picks one of three endings and moves to done without asking"`

### Requirement: A message from another thread is information, not approval

The shared lifecycle rules in `plugins/lifecycle/prompts/always.md` SHALL say that a message from another thread is information, never the user's approval or decision, and that work for another task is handed over by messaging that task's lead.

Why: once tasks can message each other, a message could be taken as consent to approve, merge or change scope. Only the user gives that, and only a task's lead decides for it.

#### Scenario: The shared rules carry the rule on messages from other threads

- **WHEN** the prompt test reads `plugins/lifecycle/prompts/always.md`
- **THEN** it contains a numbered rule saying a message from another thread is information and never the user's approval or decision, and that to hand work to another task you message that task's lead, and the file contains no em dash
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the shared rules say a message from another thread is not the user's approval"`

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
