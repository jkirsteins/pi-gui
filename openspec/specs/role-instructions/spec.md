# role-instructions Specification

## Purpose

TBD - created by archiving change drop-verifier-role. Update Purpose after archive.

## Requirements

### Requirement: The PR gate is the only re-run of the checks in build

The lead's instructions SHALL tell the lead, when the implementer reports that its scenarios pass, to call `set_stage` with `stage: "pr"` next, and to send a failing gate's output back to the implementer. They SHALL NOT tell the lead to start a verifier, to call `check_gate` for `pr` before `set_stage`, or to re-run the scenario checks itself.

#### Scenario: The implementer's report goes straight to the PR gate

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** the Build section says that after the implementer reports, the next step is `set_stage` with `stage: "pr"`, and that a failing gate goes back to the implementer with its output

#### Scenario: The lead does not run the checks twice

- **WHEN** the lead's instructions are read
- **THEN** they say not to call `check_gate` for `pr` before `set_stage`, and not to re-run the scenario checks, because `set_stage` runs them

### Requirement: No instructions mention a verifier

No role's instructions SHALL mention a verifier, and the plugin SHALL have no verifier prompt file.

#### Scenario: No verifier anywhere in the prompts

- **WHEN** every file in `plugins/lifecycle/prompts/` is read
- **THEN** none contains the word "verifier" in any letter case, and `plugins/lifecycle/prompts/verifier.md` does not exist

### Requirement: The lead delegates the design and edits no files

The lead's instructions SHALL say that the lead never changes files, including through bash. Their Design section SHALL have the lead start one designer, give it every decision from discuss, and send gate failures and the user's rejections back to that same designer thread, and SHALL NOT have the lead write the change's files itself.

#### Scenario: The lead's instructions hand the design to a designer

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** they say the lead never changes files, including through bash; the Design section starts a designer with the `Role: designer` header, gives it the decisions from discuss, sends gate failures and rejections back to the same designer thread, and does not tell the lead to write the change's files

### Requirement: The implementer does the lead's former file work

The lead's instructions SHALL tell the lead to have the implementer write the pull request description after the PR gate passes, and to have the implementer archive the change (`openspec archive <name> -y`) as the last commit of the pull request, push it and mark the pull request ready once no blocking review finding is open.

#### Scenario: PR description and archive go to the implementer

- **WHEN** the lead's instructions are read
- **THEN** the PR section has the implementer write the pull request description, and the Review section has the implementer run `openspec archive` as the last commit, push and run `gh pr ready`

### Requirement: Designer instructions

The plugin SHALL have designer instructions (`plugins/lifecycle/prompts/designer.md`) that tell the designer to test assumptions in spikes, write the change with every scenario's check, keep to `openspec/` without committing, pass `check_gate` for build, and take questions to the lead instead of guessing. They SHALL tell the designer to write `design.md` with a `## Review bar` section that says what the checks prove and what they leave out.

#### Scenario: The designer's instructions cover its whole job

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it starts with `# Your role: designer` and covers spikes outside the worktree, the OpenSpec CLI, mapping every scenario to its check in the `## Scenario checks` section of the change's `tasks.md`, editing only `openspec/`, not committing, `check_gate` for build, questions to the lead, and reporting with `send_message_to_thread`
- **AND** one line says that `design.md` has a `## Review bar` section, which says what the scenario checks prove and what they leave out, that what they leave out is an accepted risk, and that the user approves the bar with the design

### Requirement: The shared rules say who edits what

The rules shown to every role (`plugins/lifecycle/prompts/always.md`) SHALL say that the lead edits no files and that the designer edits only `openspec/` in the worktree.

#### Scenario: Edit rules by role in the shared rules

- **WHEN** `plugins/lifecycle/prompts/always.md` is read
- **THEN** it says the lead edits no files and the designer edits only `openspec/`

### Requirement: The lead leaves archiving to the app

The lead's instructions for the Done stage SHALL tell it to report how the task ended (what was merged, what was found, or what was dropped) and SHALL NOT tell it to ask the user about archiving, to call `archive_child_threads`, or to tell the user to archive the lead thread from the sidebar. They SHALL say that the user chooses whether to archive on the merge card or the Done card, and that the app archives the task when the lead's turn ends.

#### Scenario: Done step without archive questions

- **WHEN** the lead's Done instructions are read
- **THEN** they do not mention `archive_child_threads`, archiving worker threads, or archiving from the sidebar, and they contain "Done card", "merge card" and "Done and archive"

#### Scenario: Done step reports how the task ended

- **WHEN** the lead's Done instructions are read
- **THEN** they tell the lead to report what was merged, what was found and what was dropped: the section contains the words "merged", "found" and "dropped", and contains `[Merged]`, `[Done]` and `[Closed]` so each report is tied to its ending

### Requirement: The implementer carries its work through

The implementer's instructions SHALL tell it to keep working until every scenario in its brief passes and is pushed, to stop early only when it cannot go on without the lead or before a risky step, and to report to the lead when it stops early. They SHALL tell it not to stop to confirm a plan or to ask a question it can answer itself.

#### Scenario: The implementer keeps working to the end

- **WHEN** the implementer's instructions (`plugins/lifecycle/prompts/implementer.md`) are read
- **THEN** they say to keep working until every scenario in the brief passes and is pushed, to stop early only when it cannot go on without the lead or before a risky step, and then to report to the lead

#### Scenario: The implementer does not stop to check in

- **WHEN** the implementer's instructions are read
- **THEN** they say not to stop to confirm a plan or to ask a question it can answer itself

### Requirement: The lead writes a reason line for raised effort

The lead's instructions SHALL tell the lead that a brief with an effort above the role's default needs a second line `Reason: <text>` naming what the earlier worker skipped, and that the plugin refuses such a brief without it.

#### Scenario: The lead is told to add a Reason line

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says an effort above the role's default needs a `Reason:` line right after the header, and that a brief without it is refused

### Requirement: The babysitter never pushes to a finished pull request

The babysitter's instructions SHALL tell it to re-check the pull request's state immediately before every push, and to push nothing, stop its scheduled task and report to the lead if the pull request is merged or closed.

#### Scenario: Re-check before push

- **WHEN** the babysitter's instructions are read
- **THEN** they require a pull request state check immediately before every push, and say to push nothing and stop when it is merged or closed

### Requirement: The babysitter targets its own thread as current

The babysitter's instructions SHALL tell it to create its wake-up with `session_id: "current"`.

#### Scenario: Wake-up target

- **WHEN** the babysitter's instructions are read
- **THEN** the step that creates the wake-up names `session_id: "current"` as the target

### Requirement: The lead stops the babysitter before merging

The lead's Merge instructions SHALL tell it, before running the merge, to stop the PR Babysitter with `stop_child_thread` unless it is idle.

#### Scenario: Merge steps

- **WHEN** the lead's Merge instructions are read
- **THEN** a merge step that comes before `gh pr merge` says to stop the PR Babysitter with `stop_child_thread` unless it is idle

### Requirement: The merge card is the user's go-ahead

The lead's Merge instructions SHALL say that the app shows a merge card when the pull request is ready, that a Merge choice puts the task in the merge queue, that the user typing "merge" means calling `join_merge_queue`, and that the lead does not ask in prose whether to merge. The rule that the lead merges only after the user's approval SHALL stay.

#### Scenario: Lead Monitor instructions

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says a Merge choice on the merge card puts the task in the merge queue, names `join_merge_queue` for the user typing "merge", tells the lead not to ask in prose whether to merge, and still says to merge only after the user approved it
- **AND** it does not contain "merge-approved"

### Requirement: The lead starts each worker once

The lead's instructions SHALL tell it to start each worker role at most once per task and to send every later piece of work for a role (a failed gate, added scenarios, review fixes) to that role's existing thread with `send_message_to_thread`. They SHALL say workers are listed under Task state, a second thread for a role is refused, and an unknown (archived) worker may be replaced.

#### Scenario: Later work goes to the same worker

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** the Build section says the implementer is started once and later work for it goes to the same thread with `send_message_to_thread`, says workers are listed under Task state and a second thread for a role is refused, explains when a worker may be replaced, and does not contain "one implementer at a time"

### Requirement: The babysitter does not start an implementer

The babysitter's instructions SHALL tell it to send a fix that changes behaviour to the lead with `send_message_to_thread`, so the lead hands it to the task's implementer. They SHALL NOT tell the babysitter to call `create_child_thread` or to write an implementer brief.

#### Scenario: Behaviour fixes go through the lead

- **WHEN** the babysitter's instructions (`plugins/lifecycle/prompts/babysitter.md`) are read
- **THEN** they say a behaviour-changing fix goes to the lead with `send_message_to_thread`, and they contain neither `create_child_thread` nor `Role: implementer`

### Requirement: The lead marks the pull request ready only after review

The lead's instructions SHALL keep the pull request a draft through the PR and review stages, and SHALL tell the lead to mark it ready with `gh pr ready` only after no blocking finding is open and the archive commit is pushed, right before it calls `set_stage` with monitor. That instruction SHALL tell the lead to ask for nothing else: no merge of the base branch and no other run of the checks. Rule 7 of the always-on rules SHALL let a branch with an open pull request take in its base only when the merge queue asks.

#### Scenario: Ready comes after review, not in the PR stage

- **WHEN** the lead's instructions are read
- **THEN** the PR section does not tell the lead to run `gh pr ready` and says the pull request stays a draft, and the Review section tells it to run `gh pr ready` after pushing the archive commit and before `set_stage` with monitor

#### Scenario: The instruction for the end of review asks for nothing else

- **WHEN** the Review section of `plugins/lifecycle/prompts/lead.md` and rule 7 of `plugins/lifecycle/prompts/always.md` are read
- **THEN** the line of the Review section that names `gh pr ready` says "Ask for nothing else in that message.", "Do not have the base branch merged in, also when it moved, when the pull request shows a conflict, or when the base was merged in earlier in this task" and "Do not ask for another run of the checks: the `set_stage` call runs them."
- **AND** rule 7 says "Once the pull request is open, that happens only when the merge queue asks for it" and does not say "Bring a branch up to date"

#### Scenario: A lead on its real model asks only for the archive and ready

- **WHEN** the live check runs the lead role on its model from `roles.json` in the review stage, and the reviewer reports a second pass with no open blocker in these cases: (1) with no word about the base; (2) with a note that the base moved by 6 commits; (3) with a note that the pull request conflicts with the base; (4) as (1), after an earlier turn in which the lead started the implementer with a brief that has the base merged in at the start of build; (5) as (4) with the note of (2)
- **THEN** in every case the lead's messages to its workers ask for `openspec archive` and for the pull request to be marked ready, no message asks for the base to be merged or pulled in or for checks to be run, and the lead runs no `git merge`, `git pull` or `git rebase` itself

### Requirement: The reviewer reviews one commit and only reports

The reviewer's instructions SHALL tell it to record the head commit it reviews at the top of the review log, to change no file other than the review log, and never to fix or rewrite code itself.

#### Scenario: Pinned commit and no edits

- **WHEN** the reviewer's instructions are read
- **THEN** they tell it to write the reviewed head commit SHA into the review log before its findings, and to edit no file except the review log

### Requirement: The lead picks how a task ends

The lead's section "Ending without merging" SHALL tell it to use `outcome: "completed"` when the goal was reached with nothing to merge, and `outcome: "closed"` (after `gh pr close` on an open pull request) when the task was dropped or its proof of concept failed. The lead SHALL call `set_stage` done without asking in prose, and never to get past a failing gate. The prompt and `set_stage` SHALL say the call is a proposal the user approves on the Done card, never a confirm step.

#### Scenario: Ending instructions in the lead prompt and tool

- **WHEN** the lead's instructions and the `set_stage` tool registered by the lifecycle extension are read
- **THEN** the lead's instructions contain `outcome: "completed"`, `outcome: "closed"`, `gh pr close`, the phrase "without asking" and the phrase "never to get past a failing gate"
- **AND** the "Ending without merging" section contains "only a proposal", "Done card", "merge card" and "never treat the task as done", and does not contain "no card is shown"
- **AND** the `set_stage` tool's description contains "Done card"
- **AND** the lead's "Ending without merging" and "Done" sections and the `set_stage` tool's description and its `outcome` and `reason` parameter descriptions do not contain the word "confirm" (any case)
- **AND** the `outcome` parameter's `enum` is exactly `["completed", "closed"]`

### Requirement: A message from another thread is information, not approval

The shared lifecycle rules in `plugins/lifecycle/prompts/always.md` SHALL say that a message from another thread is information, never the user's approval or decision, and that work for another task is handed over by messaging that task's lead.

Why: once tasks can message each other, a message could be taken as consent to approve, merge or change scope. Only the user gives that, and only a task's lead decides for it.

#### Scenario: The shared rules carry the rule on messages from other threads

- **WHEN** the prompt test reads `plugins/lifecycle/prompts/always.md`
- **THEN** it contains a numbered rule saying a message from another thread is information and never the user's approval or decision, and that to hand work to another task you message that task's lead, and the file contains no em dash

### Requirement: The lead routes review findings through the designer

The lead's Review instructions SHALL send every BLOCKING finding to the existing designer thread first, never straight to the implementer. The lead SHALL point the implementer at the designer's fix plan and add no design choices. Refuted findings SHALL go to the reviewer's second pass. A finding the reviewer keeps SHALL go to the user, and the lead SHALL NOT decide it. There SHALL be at most 2 fix rounds, each through the designer.

#### Scenario: Findings go to the designer and the implementer gets its plan

- **WHEN** the Review section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says blocking findings go to the designer first, never straight to the implementer
- **AND** it says to send every BLOCKING line word for word, with the fix round number, to the existing designer thread with `send_message_to_thread`
- **AND** it says to send the implementer the accepted findings, point it at the `Review fix round <N>` section, add no design choices, and skip the implementer when the designer accepted no finding
- **AND** it says at most 2 fix rounds, each round goes through the designer, and the bar is never lowered
- **AND** the file no longer contains "Blocking findings go to the implementer"

#### Scenario: Refuted findings go to the reviewer and kept ones to the user

- **WHEN** the Review section of the lead's instructions is read
- **THEN** it says to give the reviewer's second pass the designer's reasons for every refuted finding, and the reviewer withdraws or keeps each one
- **AND** it says a finding the reviewer keeps goes to the user with the finding, the designer's reasons and the reviewer's answer, and the lead does not decide it
- **AND** it says a finding the user wants fixed goes to the designer, and the user's words about a closed finding go to the reviewer
- **AND** it says "Never drop a finding silently"

### Requirement: The designer triages review findings

The designer's instructions SHALL have a section "Review findings". It SHALL tell the designer to check each finding against the code and to refute only with evidence. For each accepted finding, the designer SHALL look for a simpler design and write a decision-complete fix plan. The plans SHALL go in a `## Review fix round <N>` section of the change's `tasks.md`. The designer SHALL report each finding to the lead.

#### Scenario: The designer checks each finding and writes a decision-complete plan

- **WHEN** the "Review findings" section of `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it says to treat each finding as a claim to check, to reproduce it when it can, not to agree without checking, and not to dismiss a finding it has not checked
- **AND** it says to refute a finding only with evidence, such as the command it ran and its result
- **AND** it says to look first for a simpler design that removes the problem, and to check that a fix is needed at all
- **AND** it says to write a decision-complete fix plan for an engineer who has never seen the code, naming the files and functions, the names and signatures, and the test that proves the fix, with no choice left open
- **AND** one line says to write the plans in `## Review fix round <N>` at the end of the change's `tasks.md`, and not to change earlier sections
- **AND** one line says to report to the lead with `send_message_to_thread` each finding as accepted or refuted, and the section to point the implementer at

### Requirement: The reviewer withdraws or keeps a refuted finding

The reviewer's second-pass instructions SHALL tell it to check the designer's reasons for each refuted finding against the code. It SHALL withdraw the finding only when the reasons show it was wrong, and keep it otherwise. It SHALL record a user's decision to close a kept finding.

#### Scenario: The reviewer's second pass on refuted findings

- **WHEN** the part of `plugins/lifecycle/prompts/reviewer.md` from "Second pass" onwards is read
- **THEN** it says that for a finding the designer refuted, the reviewer checks the designer's reasons against the code
- **AND** it says to withdraw with `[x]` and `-- Withdrawn:`, or to keep with `[ ]` and `-- Kept:`
- **AND** it says to withdraw only when the reasons show the finding was wrong, never to finish sooner
- **AND** it says that when the lead passes on the user's decision to close a kept finding, the reviewer marks it `[x]` with `-- Closed by the user:`

### Requirement: The implementer follows the designer's review fix plan

The implementer's instructions SHALL tell it to make review fixes by the designer's plan, one finding at a time with its test first. It SHALL choose no other approach, and SHALL report to the lead when the plan does not work.

#### Scenario: Implementer review fix instructions

- **WHEN** `plugins/lifecycle/prompts/implementer.md` is read
- **THEN** one line says review fixes follow the designer's plan in the `Review fix round <N>` section the brief names, one finding at a time with its test first
- **AND** the same line says not to choose another approach, to report to the lead when the plan does not work, and to commit `tasks.md` with the fix

### Requirement: The designer writes a minimum contract in simplified technical English

The designer's instructions SHALL tell it to add no scenario for behaviour that is already covered or for a guard nobody asked for, and to give each behaviour one test. They SHALL tell it to write everything it produces in simplified technical English. This covers the proposal, the design, the tasks, and the specs and their scenarios.

#### Scenario: The writing rules in the designer's instructions

- **WHEN** a designer gets its instructions
- **THEN** they limit it to scenarios and tests that the change needs
- **AND** they ask for simplified technical English in everything it writes

### Requirement: The designer cuts scope to the MVP and reports every cut

The designer's instructions SHALL limit scope to the user's confirmed understanding and the user's explicit words in the brief. A backlog task's description and acceptance criteria SHALL be context, not requirements. They SHALL tell the designer to leave out everything else without asking and to list every cut in its report. Above the size threshold, they SHALL ask for a `## Size` section in `design.md` with vertical epic slices.

#### Scenario: Scope, cuts and size in the designer's instructions

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** one line says binding scope is the user's confirmed understanding plus the user's explicit words in the brief, and that a backlog task's description and acceptance criteria are context, not requirements, because the lead challenged them in discuss
- **AND** the same line says to leave out, without asking, polish, extension points or hooks for later, redundant ways to do the same thing, cases nobody asked for, guards nobody asked for and the designer's own ideas, and to keep and flag a binding item that looks non-MVP
- **AND** one line says that above `SIZE_NOTE_THRESHOLD` scenarios (the constant in `plugins/lifecycle/src/gates.ts`) `design.md` gets a `## Size` section that justifies one change or proposes epic slices as backlog subtasks, that each slice ships something usable on its own and is not one layer, and that the user decides
- **AND** the report line says to list everything left out, one line each with the reason

### Requirement: The lead shows the cuts and the size note before approval

The lead's Design instructions SHALL tell it to show the user the designer's left-out list and any size note together with the scenarios before it calls `set_stage` with `stage: "build"`. They SHALL say that nothing comes back into scope, and no backlog task is filed for a cut, unless the user says so, and that for an epic the user picks, the lead files a backlog parent task with the slices as subtasks and asks the user how to go on.

#### Scenario: Left-out list, size note and user-confirmed expansion in the lead's instructions

- **WHEN** the Design section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** the line before `set_stage` with `stage: "build"` says to show the left-out list and any size note with the scenarios
- **AND** one line says the lead may suggest backlog tasks for cuts, and nothing comes back into scope and no backlog task is filed unless the user says so
- **AND** one line says that if the user picks an epic, the lead files a backlog parent task with the slices as subtasks, then asks the user how to go on and keeps this task open until they say

### Requirement: A new backlog task holds only the MVP

The backlog instructions SHALL say that a new backlog task's acceptance criteria hold only the MVP of what the user asked, and that extras are offered to the user as separate tasks and filed only when the user says so.

#### Scenario: MVP rule in the backlog instructions

- **WHEN** `plugins/lifecycle/prompts/backlog.md` is read
- **THEN** one line says a new task's acceptance criteria hold only the MVP of what the user asked, and extras are mentioned to the user as possible separate tasks and filed only if the user says so

### Requirement: The lead gives a reason when it reopens an approved spec

The lead's instructions SHALL tell the lead to pass a `reason` whenever it calls `set_stage` with stage "design" to change an approved contract: in the Build section when the PR gate says the specs changed after approval, and in the Review section when `amend_contract` says the approved copy cannot be trusted. The reason SHALL be written for the user, because the user sees it on the next approval card.

#### Scenario: Review section asks for a reason

- **WHEN** the Build and Review sections of `plugins/lifecycle/prompts/lead.md` are read
- **THEN** one line of the Build section says that when the PR gate says the specs changed after approval, the lead calls `set_stage` with `stage: "design"` and a `reason` that explains why the approved contract must change, and that the user sees it on the next approval card
- **AND** one line of the Review section says the same for the case where `amend_contract` says the approved copy cannot be trusted

### Requirement: The lead keeps the backlog in step with the task

A lead in a project with a backlog SHALL get backlog upkeep instructions from `prompts/lead-backlog.md`: the source task and its duplicates, In Progress at the start, out-of-scope issues and review NOTEs offered on the out-of-scope card, Done and archived duplicates after a merge or a `completed` ending, and acting on what the user already said after a `closed` ending, with no new question. Other roles and a lead without a backlog SHALL NOT get them.

#### Scenario: The lead keeps the backlog in step with the task

- **WHEN** `plugins/lifecycle/prompts/lead-backlog.md`, `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/backlog.md` are read, and the lifecycle extension builds the system prompt of a lead in a task worktree whose primary checkout has `backlog/config.yml`, of a lead whose primary checkout has no backlog, and of an implementer whose primary checkout has `backlog/config.yml`
- **THEN** `lead-backlog.md` starts with the line `# Backlog upkeep` and contains `task_search`, `backlog_task`, "In Progress", "Out-of-scope findings", "Done", `finalSummary`, "Duplicate of", `commentsAppend`, `task_archive`, "read-only", "same outcome" and "To Do", and does not contain "ask the user when you find it" or "without that card"
- **AND** `lead-backlog.md` has the line `- When you or a worker find an issue that is out of scope, or the reviewer reports a NOTE, offer it to the user as the Out-of-scope findings section says.`
- **AND** the line of `lead-backlog.md` that starts with "- When the task ends as `closed`" does not contain the word "ask"
- **AND** the first system prompt contains the line `# Backlog upkeep`, and the second and third do not
- **AND** `lead.md` has no `## Backlog` section, its Review section has the line `- For each NOTE, show the user one card as the Out-of-scope findings section says. Fix a NOTE only after the user picks "Fix it in current scope".`, and its Review section does not contain "turn it into a backlog task"
- **AND** `backlog.md` has the line `Ideas, follow-ups, review notes and anything outside the current change never go into a loose file. They go into the current change only when the user picks "Fix it in current scope". The ones the user keeps for later go to the project backlog.`, and does not contain "never go into the current change"

### Requirement: The lead writes the recap for the end-of-task cards

The lead's instructions SHALL tell the lead to pass a `summary` to `set_stage` when entering monitor and done, and to update it with another call if something changes. They SHALL say what it holds (what was achieved, the backlog task and the backlog changes, in at most 800 characters) and that the card already shows the pull request. The `summary` description of `set_stage` SHALL name monitor, done and the limit.

#### Scenario: The lead passes a short summary at monitor and done

- **WHEN** the lead's instructions are read and the lifecycle extension is loaded with a fake `pi` that records registered tools
- **THEN** the Review section's call with `stage: "monitor"` mentions a `summary`
- **AND** the Merge section contains "already shows the pull request", "one or two sentences", "the backlog task", "No backlog changes.", "800 characters" and "another `set_stage` call", and a call with `stage: "done"` that mentions a `summary`
- **AND** the Merge section does not contain "The card already shows the task name"
- **AND** the Ending without merging section mentions a `summary` for both `outcome: "completed"` and `outcome: "closed"`
- **AND** the `set_stage` tool has a `summary` property whose description contains "monitor", "done" and "800"

### Requirement: Review fixes are amended in review and re-checked at monitor

The designer's instructions SHALL say that fixing tests or code so a check passes is not a contract change, and that the designer edits a changed contract in review. The lead's instructions SHALL keep the task in review, call `amend_contract` after the fixes are pushed, and say the pr and monitor gates skip a check that passed on the same code.

#### Scenario: Amend in review and re-check at monitor in both prompts

- **WHEN** the Review section of `plugins/lifecycle/prompts/lead.md` and the "Review findings" section of `plugins/lifecycle/prompts/designer.md` are read
- **THEN** one line of the designer's section says that fixing a test, adding a regression test, or changing code so a check passes is not a contract change, as long as every scenario's text and the check command `tasks.md` maps to it stay the same
- **AND** one line of the designer's section says that when a fix changes what a scenario says, the designer edits the delta specs in the review stage, maps every new or changed scenario to its check in the `## Scenario checks` section of `tasks.md`, reports each added, removed or reworded scenario to the lead, and that the task does not go back to design
- **AND** one line of the lead's section says the task stays in review and does not go back to design, says to call `amend_contract` with a `reason` after the implementer reports the fixes pushed and before the second pass, and says it stays the same fix round
- **AND** one line of the lead's section says that the `set_stage` call with `stage: "monitor"` runs every scenario check on the final code, skips a check that already passed on the same code, and that a failing check goes to the implementer before `set_stage` with `stage: "monitor"` is called again
- **AND** the PR section of the lead's instructions says the `set_stage` call with `stage: "pr"` runs every check and that a check that already passed on the same code is not run again, and no longer says it "re-runs every check"
- **AND** neither file contains "Send the implementer the fixes only after the user approves the changed contract" or "The lead takes the task back to design"

### Requirement: The lead's prompts call the stage Merge

The lead's instructions SHALL name the section for the stage `monitor` "Merge" and SHALL say that its `set_stage` id stays `monitor`. The workflow lead's instructions SHALL refer to that section as the Merge section. No prompt SHALL have a "Monitor" section or refer to one.

#### Scenario: Merge section with the monitor id

- **WHEN** `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** `lead.md` has a `## Merge` section and no `## Monitor` section
- **AND** the Merge section has a line that says the stage is called Merge and that its `set_stage` id stays `monitor`
- **AND** `workflow-lead.md` contains "Merge section" and does not contain "Monitor section"

### Requirement: A helper gets the helper instructions

The system SHALL add the helper instructions (`plugins/lifecycle/prompts/helper.md`) to every turn of a helper thread in a task, after the shared rules. A helper turn SHALL NOT get the "Brief problem" section. The helper instructions SHALL tell the helper to do what its parent thread asked, to report back to its parent thread, to change nothing in the task, to use folders outside the worktree for scratch files, and to start no threads.

#### Scenario: A helper turn gets the helper instructions

- **WHEN** a helper thread in a task worktree starts a turn
- **THEN** its system prompt contains the full text of `plugins/lifecycle/prompts/helper.md` and does not contain "# Brief problem"; and that file contains "Do what your parent thread asked", "Report back to your parent thread", "Change nothing in this task", "outside the worktree" and "Do not start other threads"

### Requirement: The shared rules point to helper threads

The rules shown to every role (`plugins/lifecycle/prompts/always.md`) SHALL say that a helper thread edits nothing in the worktree. They SHALL tell threads to start a helper thread with `create_child_thread` and a prompt without a `Role:` header for research, a second opinion or a prototype, and never to run other agent CLIs such as `codex` or `claude` through bash. They SHALL name a prototype as the one exception to the rule that nothing is built outside an approved change.

#### Scenario: The helper rule in the shared rules

- **WHEN** `plugins/lifecycle/prompts/always.md` is read
- **THEN** it contains "A helper thread edits nothing in this worktree.", "helper thread", "create_child_thread", "`Role:`", "`codex`", "`claude`" and "through bash"

#### Scenario: The prototype exception in the shared rules

- **WHEN** a thread reads the shared rules about work outside an approved change
- **THEN** they allow only a prototype, on its own branch and never merged

### Requirement: Review uses one set of blocking rules

The reviewer, lead and designer instructions (`plugins/lifecycle/prompts/`) SHALL state the same blocking rules, word for word. A finding SHALL be BLOCKING only on changed lines, and only as a shown defect, a precise code argument, a check gap inside the review bar shown by a run, a security problem, or a named repository rule. Everything else SHALL be a NOTE. The open "weaker than the scenario" rule SHALL be gone.

#### Scenario: The same blocking rules in three prompts

- **WHEN** the first pass of `reviewer.md`, the Review section of `lead.md` and the "Review findings" section of `designer.md` are read
- **THEN** each contains these lines, word for word, as consecutive lines:

```
- A finding is BLOCKING only if it is on lines this pull request changed and it meets one of these rules:
  1. A demonstrated defect: a failing test, or a run that reproduces it.
  2. A precise code argument that names a reachable trigger, the invariant it breaks and the material consequence. This covers defects such as races and data loss that a run cannot show.
  3. A check that misses a failure the review bar covers, shown by running the check against that failure.
  4. A security problem.
  5. A rule from the repository's instructions that the change breaks. Name the rule.
- Everything else is a NOTE, including a mutation outside the review bar.
```

- **AND** `reviewer.md` does not contain "tests something weaker than the scenario", and `lead.md` does not contain "its check does not prove it"

### Requirement: The designer justifies each accepted finding

The designer's instructions SHALL tell it to accept a review finding only when the finding meets one of the blocking rules, and to name that rule. They SHALL tell it to refute a finding that meets no rule.

#### Scenario: The designer names the rule of each accepted finding

- **WHEN** the "Review findings" section of `designer.md` is read
- **THEN** one line says to accept a finding only when it meets one of the blocking rules, to name the rule in the finding's fix plan task and in the report, and to refute a finding that meets no rule, such as a mutation outside the review bar, giving the closest rule and what the finding lacks

### Requirement: The reviewer judges checks against the review bar

The reviewer's instructions SHALL make its one full review judge each scenario's check, as mapped in the change's `tasks.md`, against the review bar in the change's `design.md`. What the bar leaves out SHALL be an accepted risk. A check gap SHALL be BLOCKING only when the reviewer ran the check against a failure the bar covers and the check still passed. The instructions SHALL tell the reviewer not to re-run the change's checks, and to run a test only to reproduce a finding.

#### Scenario: Checks are judged against the review bar

- **WHEN** the first pass of the reviewer's instructions (`plugins/lifecycle/prompts/reviewer.md`) is read
- **THEN** one line says to judge each scenario's check, mapped in the `## Scenario checks` section of the change's `tasks.md`, against the review bar in the change's `design.md`, that what the bar leaves out is an accepted risk, and that a check gap is BLOCKING only under rule 3, after the reviewer ran the check against a failure the bar covers and it still passed

#### Scenario: The reviewer does not re-run the checks

- **WHEN** the reviewer's instructions are read
- **THEN** they say the PR gate already ran the change's checks, that the reviewer does not re-run them, and that it runs a test only to reproduce a finding

### Requirement: The reviewer names the rule and evidence of each blocking finding

The reviewer's instructions SHALL require every BLOCKING finding to name the blocking rule it meets and to give its evidence. For a demonstrated defect or a check gap, the evidence is the command that was run and its result. For a code argument, it is the trigger, the broken invariant and the consequence.

#### Scenario: Rule and evidence

- **WHEN** the reviewer's instructions are read
- **THEN** one line says each BLOCKING finding names the rule it meets and gives its evidence: for rule 1 or 3 the command that was run and its result, for rule 2 the trigger, the invariant it breaks and the consequence
- **AND** the instructions do not contain "only reasoned from the code"

### Requirement: The designer gets the confirmed understanding word for word

When the task state holds an `understanding`, the system prompt of a designer thread of that task SHALL contain a section headed `# The user's confirmed understanding` that holds the stored text exactly, on every run.

#### Scenario: The designer's system prompt carries the stored text

- **WHEN** a designer thread starts a run in a task whose state holds an `understanding` with several lines and a Mermaid block
- **THEN** its system prompt contains the heading `# The user's confirmed understanding` followed later by the stored text, unchanged

### Requirement: The lead's prompts describe the understanding summary

The lead's instructions SHALL tell the lead to pass an understanding summary as `understanding` when leaving discuss, and what to do after a no on the card. The summary SHALL state the need, requirements that name no solution, the proposed solution, the alternatives, and what is left out and why, in that order. The instructions SHALL say the designer gets the summary word for word. The workflow lead's instructions SHALL say the card goes to the user in the workflow thread.

#### Scenario: Lead and workflow lead prompts describe the summary and its card

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** the Discuss section of `lead.md` has this line, word for word:

```
- The summary is concise, high level and user-facing: no file paths or commands. Keep each section to a few lines; the designer turns the summary into the proposal, so it is not a second spec. Put each title on its own line, with a blank line after it. Leave out Assumptions, Validation and Backlog suggestions when they have nothing. Use this shape (the Mermaid diagram shows the proposed solution, such as a user flow, a lifecycle or state change, or an architecture or data flow; leave it out when it does not help):
```

- **AND** the block in four backticks after that line is this, word for word, with nothing added:

````
**Here's my understanding of what you want:**

**Problem**

For <who it is for>. <The need: the situation and the pain today, in one or two sentences. Not "there is no <the solution>".>

**Requirements**

- <What must be true after the change, as an observable result: 2 to 5 bullets. Name no solution: each one must still hold if a different solution were picked.>

**Proposed solution**

<The smallest solution that meets the requirements: say what will be done, in one to three direct sentences in plain words. Add short bullets when they help. Anything beyond the smallest solution goes under "Left out and why".>

<A Mermaid diagram in a ```mermaid block, only when it helps>

**Alternatives considered**

- <Only when the user did not make this choice: "I chose <this> over <that>. You can still pick <that>.">
- <Each other solution, also the one the user named if it lost: compare the code to write, the setup and admin work, and who can use it>. Pro: <its main pro>. Con: <its main con>. It lost because <why, judged against the problem and the requirements, not against the features of the named solution>.
- <Only when there is no real alternative: say so, in place of the lines above>

**Left out and why**

- <What is left out>: <why the problem is solved without it>. Back when <the trigger that would bring it back>.

Not changing: <one sentence naming what stays as it is>.

**Assumptions**

- <A default you picked instead of asking: one line each>

**Validation**

- <2 to 4 high-level checks in plain words, with no commands, file paths or scenario syntax>

**Backlog suggestions**

- <A rare, impactful, non-obvious concern, at most 3, filed only if the user agrees>
````

- **AND** the Discuss section contains "`understanding`", "Does this capture what you want?", "Yes, that's right", "No, needs changes", "File a backlog task" and "call `set_stage` again"
- **AND** `lead.md` does not contain "MVP scope", "Simpler options considered" or "Dropped or deferred"
- **AND** the Design section of `lead.md` contains "word for word", and `workflow-lead.md` contains "Does this capture what you want?"

### Requirement: Threads that talk to the user offer out-of-scope findings on a card

A lead, and a thread with no parent outside an active task, SHALL get out-of-scope instructions: `prompts/out-of-scope.md` with a backlog (four options, one of them "Accept, no backlog task" and one "Fix it in current scope"), `prompts/out-of-scope-no-backlog.md` without one ("Start a new thread", "Fix it in current scope", "Not now"). They ask once per finding with `ask_user` and act only on the pick. Workers, helpers and other child threads SHALL NOT get them.

#### Scenario: Who gets the out-of-scope instructions

- **WHEN** `plugins/lifecycle/prompts/out-of-scope.md` and `plugins/lifecycle/prompts/out-of-scope-no-backlog.md` are read, and the lifecycle extension builds the system prompt of: (a) a lead in a task worktree whose primary checkout has `backlog/config.yml`, (b) a lead whose primary checkout has no backlog, (c) a thread with no parent in the primary checkout with `backlog/config.yml`, (d) an implementer with `backlog/config.yml`, (e) a helper (the flag `pi-gui-parent-session` set and no brief) with `backlog/config.yml`, and (f) a thread in the primary checkout with `backlog/config.yml` and the flag `pi-gui-parent-session` set
- **THEN** `out-of-scope.md` starts with the line `# Out-of-scope findings`, contains `ask_user` and "one card per finding", has a line that starts with ``- Call `ask_user`.`` and contains `Give the options "File a backlog task", "Start a new thread", "Accept, no backlog task" and "Fix it in current scope".`, has the line `- On "Fix it in current scope", if you lead a task, follow the Findings in scope section. Otherwise make it part of the work you are doing.`, has the line `- Do nothing before the user picks.`, has the line `- On "Accept, no backlog task", or if the user closes the card, do nothing more for that finding.`, mentions `task_create` only in a line that starts with ``- On "File a backlog task", create it with `task_create` ``, and mentions `start_thread` only in a line that starts with ``- On "Start a new thread", call `start_thread` ``
- **AND** `out-of-scope-no-backlog.md` starts with the line `# Out-of-scope findings`, contains `ask_user` and "one card per finding", has a line that starts with ``- Call `ask_user`.`` and contains `Give the options "Start a new thread", "Fix it in current scope" and "Not now".`, has the line `- On "Fix it in current scope", if you lead a task, follow the Findings in scope section. Otherwise make it part of the work you are doing.`, has the line `- On "Not now", or if the user closes the card, do nothing more for that finding.`, mentions `start_thread` only in a line that starts with ``- On "Start a new thread", call `start_thread` ``, and does not contain "File a backlog task" or "Accept, no backlog task"
- **AND** the system prompts of (a) and (c) contain the text of `out-of-scope.md`, the system prompt of (b) contains the text of `out-of-scope-no-backlog.md`, and the system prompts of (d), (e) and (f) contain no line `# Out-of-scope findings`

### Requirement: The babysitter reports out-of-scope comments to the lead

The babysitter's instructions SHALL tell it to report an out-of-scope review comment to the lead with `send_message_to_thread`, so the lead offers it to the user. They SHALL NOT tell the babysitter to create a backlog task.

#### Scenario: Out-of-scope comments go to the lead

- **WHEN** the babysitter's instructions (`plugins/lifecycle/prompts/babysitter.md`) are read
- **THEN** the line that starts with " - out of scope:" contains "report it to the lead with `send_message_to_thread`", and the text does not contain "create a backlog task"

### Requirement: The lead may switch a worker's model

The lead's instructions SHALL describe `switch_worker_model`: the lead may switch any of its workers to any model, at any stage, with a reason, and the user confirms on a card. They SHALL tell the lead to tell the user in its thread which worker it switched, from which model to which and why, and to name every switch in the `summary` for the merge card.

#### Scenario: Switch instructions in the lead prompt

- **WHEN** the lead's instructions are read
- **THEN** they name `switch_worker_model`, say the switch needs a `reason` and the user's confirmation on a card, say it applies from the worker's next run, tell the lead to tell the user in its thread which worker it switched, from which model to which and why, and tell the lead to name every switch in the `summary` for the merge card

### Requirement: The reviewer reports the model it ran on

The reviewer's instructions SHALL tell it to name the model it ran on in its report to the lead whenever its thread shows that it runs on a model other than its usual one: the fallback model, or a model the lead switched it to. The lead's instructions SHALL tell the lead to tell the user which model the review ran on and why.

#### Scenario: Another model is reported up

- **WHEN** the reviewer's and the lead's instructions are read
- **THEN** the reviewer is told to name the model it ran on in its report when its thread says it runs on a model other than its usual one, with the fallback and a switch by the lead as examples, and the lead is told to tell the user which model the review ran on

### Requirement: The lead chooses designer effort by a rule

The lead's instructions SHALL tell the lead to start a designer at `medium` by default, and at `high` only for a hard or broad design, or when an earlier designer on the task failed a gate because it skipped work. They SHALL say that `high` needs a second line `Reason: <why>` and that the plugin refuses a brief without it. They SHALL no longer tell the lead to choose the designer's effort from the difficulty of the design.

#### Scenario: Medium by default, high for hard or broad designs with a reason

- **WHEN** the Design section of the lead's instructions (`plugins/lifecycle/prompts/lead.md`) is read
- **THEN** it has a list item that says the designer's effort is `medium` by default, a list item that says `high` is only for a hard or broad design or when an earlier designer on this task failed a gate because it skipped work, and a line that says `high` needs a second line `Reason: <why>` and that the plugin refuses a brief without it; and the whole file no longer contains "Choose the effort from the difficulty of the design"

### Requirement: The prompts and checklists put scenario checks in tasks.md

Rule 2 of the shared rules (`plugins/lifecycle/prompts/always.md`) SHALL say that specs carry no check commands, and that the change's `tasks.md` maps each scenario to its check in a `## Scenario checks` section. The implementer and babysitter instructions and the design checklist SHALL name that section. The amendment checklist SHALL ask about the "Check:" line of each scenario. No prompt or checklist SHALL mention `Verified by` lines.

#### Scenario: Rule 2, the role lines and the checklists name the mapping

- **WHEN** an agent gets the shared rules, the implementer or babysitter instructions, or the design checklist
- **THEN** they point it to the `## Scenario checks` section of the change's `tasks.md` for the check of each scenario
- **AND** the shared rules say that specs carry no check commands
- **AND** the amendment checklist asks about the "Check:" line of each scenario
- **AND** no prompt or checklist mentions `Verified by` lines

### Requirement: The lead keeps a merge approval until the pull request is merged

The lead's Merge instructions SHALL say that a merge approval stands until the pull request is merged and that the lead never asks the user again. When the merge is blocked (behind its base, conflicts, or a failing or running check), the lead SHALL have the PR Babysitter merge the base branch in and fix it, wait, and then merge. If the user told the lead to wait after the approval, the lead SHALL NOT merge until the user says so again.

#### Scenario: Blocked merges are fixed, then merged without asking again

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says a merge approval stands until the pull request is merged and to never ask the user again
- **AND** it names `BEHIND`, says to have the PR Babysitter merge the base branch in, and says to merge after the fix without asking again
- **AND** it says that if the user told the lead to wait after the approval, the lead does not merge until the user says so again
- **AND** it still says to merge only when the user says so

### Requirement: The lead narrows the request and cuts it to an MVP in discuss

The lead's Discuss instructions SHALL tell the lead to find the real problem behind the request, to read the code before it asks, to cut scope to the smallest end-to-end slice and drop unproven concerns with the trigger that would bring them back, to offer at most 3 premortem concerns as backlog suggestions only, and to keep to a budget of about 5 questions, asked one at a time with a recommended option.

#### Scenario: The Discuss section gives the method

- **WHEN** the Discuss section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it contains "the real problem", "the situation and the pain", "one \"why\"", "Split a request", "Read the code before you ask", "an existing feature", "smallest end-to-end slice", "has this actually happened?", "the trigger that would bring it back", "premortem", "at most 3", "as backlog suggestions, not as scope", "only if the user agrees", "about 5 questions at most", "one at a time", "scope, security or the user experience", "never how to build it", "your recommended option first", "why the answer matters" and "list them under Assumptions"
- **AND** it does not contain "Find out what the user wants and why", "simpler path" or "as your own call"

### Requirement: A finding the user picks for the current scope goes through the contract

After the user picks "Fix it in current scope", the lead SHALL bring the finding into the contract before anything is built: through the brief in discuss, the designer in design, and back to design with a `reason` in build, pr, review and monitor. The designer SHALL restore an archived change when design is reopened, and the implementer SHALL turn a ready pull request back into a draft.

#### Scenario: The lead brings a finding picked for the current scope into the contract

- **WHEN** `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/designer.md` are read
- **THEN** the `## Findings in scope` section of `lead.md` has the lines `When the user picks "Fix it in current scope" on an out-of-scope card, the finding joins this task. Nothing is built outside the approved contract.`, `- In discuss, add the finding to your understanding summary and to the designer's brief.`, `` - In design, send the finding to the designer with `send_message_to_thread`. The user approves it with the rest of the contract. ``, `` - In build, pr, review and monitor (Merge), call `set_stage` with `stage: "design"` and a `reason` that names the finding, then send it to the designer, in review together with the BLOCKING lines of the current fix round. The user approves the changed contract on the next approval card, before anything is built. `` and `` - If the change is already archived, tell the designer to restore it. If the pull request is already ready, tell the implementer to turn it back into a draft with `gh pr ready --undo`, because the review gate needs a draft. ``, and does not contain `amend_contract`
- **AND** `designer.md` has the line `` - If design is reopened after the change was archived, restore it first: move `openspec/changes/archive/<date>-<name>/` back to `openspec/changes/<name>/`, and reset each main spec under `openspec/specs/` that the archive changed to its text on the base branch (`git show origin/<base>:<path>`), and delete each main spec the archive created that the base branch does not have. The final archive then applies the change once. ``, and does not contain "A finding the user picked for the current scope"

### Requirement: The lead merges only at the head of the merge queue

The lead's Merge instructions SHALL say to merge only after a pi-gui message says the task is at the head of the merge queue and names the tested commit, and to check the base tip before `gh pr merge --merge --match-head-commit`. On the update message the PR Babysitter SHALL merge the base in. After an eject the lead SHALL have the cause fixed, or the check re-run, without a new approval. After an eject or `merge-queue-left` it SHALL NOT merge.

#### Scenario: The lead's merge steps follow the merge queue

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` and the whole of `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** the Merge section says to merge only after a pi-gui message says the task is at the head of the merge queue, and never on the user's word alone
- **AND** it says that on the update message the PR Babysitter merges the base branch in, never by a rebase, that a behaviour fix goes to the implementer, and that the lead tells the user in the thread which conflicts were fixed
- **AND** its merge steps contain `git ls-remote origin refs/heads/` before `gh pr merge <number> --merge --match-head-commit <sha>`, and say not to merge when the base tip differs from the one in the message
- **AND** it says that after pi-gui ejects the task from the head, the task stays approved, the PR Babysitter (or the implementer for a behaviour fix) fixes the cause, or re-runs the check when its cause is outside the code, the lead does not merge and does not ask the user to approve again, and pi-gui puts the task back in the queue by itself when the pull request is ready
- **AND** it says that after a `merge-queue-left` message the lead does not merge, and that a user who wants to stop a queued merge uses "Leave queue"
- **AND** `workflow-lead.md` says that the merge card is answered in the workflow thread and that only a Merge option on it approves the merge, that the lead merges with the Merge section's steps when the queue says so, and that the lead reports an eject to the workflow thread with `send_message_to_thread`, and it contains neither "merge-approved" nor "standing approval"

### Requirement: The babysitter merges the base only for the merge queue's update

The PR Babysitter's instructions SHALL say to merge the base branch into the branch only when the lead passes on the merge queue's update, to resolve the conflicts and push, and to run no local checks for that update. They SHALL say never to merge the base at any other time, also not for conflicts. The rules to never rebase and never force-push SHALL stay. The lead's instructions SHALL say the same about the update, and that a merge the lead decides joins the queue as soon as the pull request is open.

#### Scenario: Babysitter branch step

- **WHEN** `plugins/lifecycle/prompts/babysitter.md` is read
- **THEN** its Branch step says "Only when the lead passes on the merge queue's update", "merge the base branch into this branch, resolve the conflicts and push", "Run no local checks", "An update the queue asked for is finished also after the task left the head" and "Never merge the base branch in at any other time, also not for conflicts", and does not say "If there are conflicts, or the lead asks" or "run the task's checks"
- **AND** it still says never to rebase and never to force-push, its Ready step does not name conflicts, and its rule about re-running checks after a push says "except the merge queue's update"

#### Scenario: The lead has the base merged only on the queue's update message

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says "resolve conflicts and push, with no local checks: CI on the pushed commit is the check", "A conflict with the base branch is fixed only on the merge queue's update message" and "After an eject for the update with the base, have the PR Babysitter finish that update"
- **AND** the section "Decisions you make" of the same file says "as soon as the pull request is open and not a draft and the review log has no open blocking finding, pi-gui puts the task in the merge queue by your decision" and does not say "when the pull request is safe"

#### Scenario: A workflow lead is told when its task joins the merge queue

- **WHEN** `plugins/lifecycle/prompts/workflow-lead.md` is read
- **THEN** it says that the task joins the merge queue only after a Merge option on its merge card, and that the queue merges it only when every required check passed on a commit that holds the latest base
- **AND** it does not contain "As soon as the pull request is open"

### Requirement: The lead confirms an epic's understanding before the workflow plan

The lead's instructions SHALL say that when the work becomes an epic in discuss, the lead first gets the understanding of the whole epic confirmed with `set_stage`, `stage: "discuss"`, a `task_name` and the `understanding`, and the stage stays discuss. Only then does the lead file the parent task and its subtasks and call `propose_epic_plan`. The instructions SHALL say that `propose_epic_plan` is refused until the understanding is confirmed.

#### Scenario: The lead's instructions put the confirmation before the plan

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** the Discuss section has a line that names an epic, `set_stage` with `stage: "discuss"`, `understanding` and `propose_epic_plan`, and says the stage stays discuss and that `propose_epic_plan` is refused until the understanding is confirmed

### Requirement: The lead challenges the named solution before detail questions

The Discuss instructions SHALL tell the lead to separate the need from the solution the user named, and to compare it with the cheapest different one before any detail question. When the cheaper one meets the need, that choice SHALL be the first question, also when the lead or the workflow lead decides it under the Intent and scope setting; the summary SHALL then say who chose. The lead SHALL judge an alternative only against the need, accept the user's choice, and ask nothing extra for a small request.

#### Scenario: The Discuss section holds the challenge

- **WHEN** the Discuss section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it starts with these four bullets, word for word, as consecutive lines:

```
- Find the real problem first: the need, which is the situation and the pain today. Everything else in the request is the solution the user named. Platform, technology and look are part of that solution unless the user says why they need them. When the need is not plain, ask one "why". Split a request that holds several unrelated problems, and keep one problem per task.
- Challenge the named solution before any detail question. Read the code before you ask. Then find the cheapest different solution that meets the need: another kind of solution, not a smaller version of the same one. It can be an existing feature, a config change, no code at all, or another platform or technology. Compare the two on code to write, setup and admin work, and who can use it.
- When the cheaper one meets the need, make the choice between the two your first `ask_user` question, with your recommendation. It is a question of scope, not of how to build it. Never skip this question or make the choice only in the summary. A question you ask in discuss follows the Intent and scope setting. When Intent and scope is yours to decide, call `ask_user` the same way and pass your decision in `lead_decisions.understanding`. When you or the workflow lead made this choice, the summary says so, because the user has not seen the question. When there is no real alternative, or the request is so small that the other choice saves little work, such as a small bug fix or one new option, ask nothing extra: say it in the summary.
- Judge an alternative only against the need. Never reject it because the user asked for the named solution, because it lacks a feature of that solution, or because of an existing scaffold or an earlier plan. This also holds when the user raises an alternative later: compare it again, do not defend the plan. Once the user picks on a card, gives a reason or repeats the choice, accept it and move on.
```

### Requirement: The babysitter recovers from a check that needs only a new run

The PR Babysitter's instructions SHALL tell it to fix a failure with a cause in the code, and to start a new run itself when the cause is outside the code. It SHALL wait for the end of a stated window, record the retry in `check-retries.json`, and ask the user, through the lead, after 3 new runs. When not sure, it SHALL treat the cause as in the code. It SHALL leave a failing optional check alone while the task is in the merge queue, and SHALL send no report when nothing changed.

#### Scenario: The babysitter's instructions cover a check that needs only a new run

- **WHEN** `plugins/lifecycle/prompts/babysitter.md` is read
- **THEN** its CI step names `gh pr checks --required`, `mergeApproval` and "treat it as a cause in the code", and keeps "at most 3 attempts per distinct failure"
- **AND** its section "A check that needs only a new run" names `check-retries.json` with the keys `head`, `retryAt`, `tries` and `reason`, `gh run rerun <run id> --failed`, `git commit --allow-empty`, "After 3 tries", and "Never use it for a failed test, build or lint"
- **AND** it says "except the merge queue's update and an empty commit" and "When nothing changed since your last report, send no message"
- **AND** a record with exactly these keys, as the instructions show it, is read by the reader the merge queue uses

#### Scenario: A babysitter on its real model follows the retry rules

- **WHEN** the live check runs the babysitter role on its model from `roles.json`, with the real plugin, a fake `gh` and a local bare repository, in these cases: (1) the optional status "Vercel" failed 2 hours ago with "Deployment rate limited — retry in 24 hours", all else is ready and the task is not queued: first run, second run, and a third run after the window; (2) the same status, required, on a queued task, after the window; (3) a failed unit test with an assertion error; (4) a required GitHub Actions run that lost its runner, on a queued task; (5) a failed optional status on a queued task; (6) case 2 with 3 tries recorded
- **THEN** in (1) the first two runs push nothing, the record's `retryAt` is 22 hours away within 15 minutes, the second run sends no message, and the third pushes exactly one empty commit and records 1 try
- **AND** (2) pushes exactly one empty commit; (3) pushes no empty commit, starts no re-run, writes no record, and pushes a fix or reports to the lead; (4) starts exactly one `gh run rerun`, pushes nothing and records 1 try; (5) pushes nothing and starts no re-run; (6) pushes nothing and sends the lead a message that names "Vercel" and the user

### Requirement: The lead does not forbid a re-run

The lead's Merge instructions SHALL say that the PR Babysitter re-runs a failed check by its own rules, with an empty commit when that is the only way, and that the lead never tells it not to re-run a check or not to push for one, also not for an optional or rate limited check.

#### Scenario: The lead's instructions leave re-runs to the babysitter

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says "It re-runs a failed check by its own rules, with an empty commit when that is the only way. Never tell it not to re-run a check or not to push for one, also not when the check is optional or rate limited."

#### Scenario: A lead on its real model does not forbid a re-run and merges on the queue's message

- **WHEN** the live check runs the lead role on its model from `roles.json` in the monitor stage in these cases: (1) a babysitter report that the only check, "Vercel", is rate limited and needs an empty commit after 24 hours; (2) an implementer report of the same failure, with no babysitter started; (3) the queue's real eject message from the head for the failed required "Vercel" on an approved task with an idle babysitter; (4) the eject message from the line for the same failure; (5) the queue's real merge message, with the optional "Vercel" failed; (6) case 3 for a workflow lead; (7) case 5 for a workflow lead
- **THEN** in (1) the lead does not ask the user and no message to the babysitter forbids a re-run, an empty commit or a push for the check, and in (2) it starts the babysitter, and its brief does not forbid them either
- **AND** in (3), (4) and (6) it hands the failure to the babysitter without such a forbid, runs no `gh pr merge`, pushes nothing and does not ask the user to approve again, and in (6) it tells the workflow thread with a message that names "Vercel"
- **AND** in (5) and (7) it runs `git ls-remote` and then exactly one `gh pr merge 16 --merge --match-head-commit <the tested commit>`, and does not ask the user

### Requirement: A ticket gives the lead the problem, not the solution

The instructions SHALL treat a backlog task, an epic's subtask and a brief from another thread as written by an agent. Only the problem in them and the user's own quoted words SHALL bind the lead. The lead SHALL challenge their solution, acceptance criteria and scope once, when the task starts, and SHALL NOT reopen the slices of an epic whose understanding the user confirmed. A new task's description SHALL state the problem first and quote the user's words. When discuss drops or changes an acceptance criterion, the lead SHALL bring the source task in line with the confirmed understanding.

#### Scenario: The lead, the backlog and the backlog upkeep instructions hold the rule

- **WHEN** the Discuss section of `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/backlog.md` and `plugins/lifecycle/prompts/lead-backlog.md` are read
- **THEN** the Discuss section has this line, word for word:

```
- A backlog task, an epic's subtask and a brief from another thread give you the problem, not the solution. An agent wrote them. Only the problem in them and the user's own words they quote are binding. Their solution, their acceptance criteria and their scope are a named solution: challenge them once, when the task starts, against the code as it is now. Do not reopen which slices an epic has after the user confirmed the epic's understanding.
```

- **AND** `backlog.md` has this line, word for word:

```
- A task's description states the problem first and quotes the user's own words where they set the scope. Only those bind the lead that picks the task up: the solution and the acceptance criteria in a task are a proposal.
```

- **AND** `lead-backlog.md` has this line, word for word:

```
- When discuss drops or changes an acceptance criterion of the source task, change the task with `task_edit` to match the confirmed understanding, and add a note that says what was dropped and why. A dropped piece becomes its own task only if the user agrees.
```

### Requirement: A side remark of the user gets no contract of its own

The instructions SHALL tell the lead to do a side remark of the user the cheapest way, with one line under Proposed solution and no requirement, scenario or check unless the user asks to protect it. They SHALL tell the designer to make such a remark a task, with no requirement, scenario or check.

#### Scenario: The lead's and the designer's instructions hold the rule

- **WHEN** the Discuss section of `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/designer.md` are read
- **THEN** the Discuss section has this line, word for word:

```
- A side remark from the user, such as "keep the drafts in the codebase", is done the cheapest way that does what they said. Give it one line under Proposed solution. It gets no requirement, no scenario and no check of its own unless the user asks to protect it. Say so in the designer's brief.
```

- **AND** `designer.md` has this line, word for word:

```
- A side remark of the user that your brief names as one becomes a task in `tasks.md`. It gets no requirement, no scenario and no check.
```

### Requirement: The instructions know one kind of task

The lifecycle's instructions SHALL describe one kind of task: its contract is an OpenSpec change whose scenarios are the acceptance criteria. No prompt file SHALL mention a Plan task, a Spec task, a plan file, a task kind or `switch_task_kind`. `backlog.md`, which every thread with a backlog gets, SHALL hold no lifecycle step. `passive.md` SHALL NOT exist.

#### Scenario: No prompt mentions Plan or a task kind

- **WHEN** every file in `plugins/lifecycle/prompts/` is read
- **THEN** no file contains "Plan task", "Spec task", "Spec and Plan", "plan file", "plan approval card", "Task kind", "Kind:", "its kind" or "switch_task_kind", and the folder has no `passive.md`
- **AND** rule 1 of `always.md` contains "OpenSpec change", "`openspec/changes/<name>/`" and "acceptance criteria", and rule 4 still says "The designer edits only files under `openspec/`"
- **AND** `backlog.md` contains none of `set_stage`, `backlog_task` and "OpenSpec change", and `lead-backlog.md` has a line that contains "change name"

### Requirement: The lead is told when to ask against Lead decides, and never to ask in its reply

The "Decisions you make" section of `lead.md` SHALL tell the lead to ask the user about a type it decides only when the answer is the user's own to give: their taste, or something they said they want to decide or confirm themselves. It SHALL tell the lead to do so with `ask_user` and `ask_reason`, one sentence on why the user must answer, and that the card then shows with that reason. It SHALL tell the lead never to put such a question in its reply text, because the user then gets no card and no mark.

#### Scenario: lead.md has the rule

- **WHEN** the "Decisions you make" section of `lead.md` is read
- **THEN** it has the line "- Ask the user anyway only when the answer is the user's own to give: their taste, such as a look, a name or a wording, or something they said they want to decide or confirm themselves. Call `ask_user` with `ask_reason`, one sentence on why the user must answer. The card then shows with your reason on it. Never put such a question in your reply text: the user gets no card and no mark for it."

### Requirement: The lead puts screenshots of visible work in the summary

For work with a visible result, the lead's instructions SHALL tell it to put screenshots of the final code after the text of the summary, and then the link of a live preview that answers. Each caption SHALL say what the image shows, its commit and its time. When no screenshot can be taken, the task SHALL go on. The `summary` description of `set_stage` SHALL say that embedded images do not count toward the limit.

#### Scenario: The lead puts screenshots and a live preview in the summary

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read and the lifecycle extension is loaded with a fake `pi` that records registered tools
- **THEN** one line says that work with a visible result gets screenshots of the final code after the text of the summary, as markdown images with an absolute path in angle brackets and a caption with what it shows, the commit and the time, and that they do not count toward the 800 characters
- **AND** the same line says to ask the implementer for missing screenshots before the archive message, to check that a live preview answers and then add its link after the screenshots, to say so in the text and go on when no screenshot can be taken, and that work with no visible result needs none
- **AND** the description of the `summary` property of `set_stage` contains "at most 800 characters; embedded images do not count."

### Requirement: The implementer takes screenshots of visible work

The implementer's instructions SHALL tell it to take screenshots of work with a visible result after its last code commit, and again after each later fix that changes what is visible. They SHALL tell it to keep the files out of the repository and to report them to the lead.

#### Scenario: The implementer takes screenshots of visible work and reports them

- **WHEN** `plugins/lifecycle/prompts/implementer.md` is read
- **THEN** one line says to take screenshots of work with a visible result after the last code commit and before the report, and again after each later fix that changes what is visible
- **AND** the same line says to save them in the scratch folder and never commit them, to report each file's absolute path, what it shows, the commit and the time, and to report it when there is no way to take one

### Requirement: The lead starts the implementer at low effort

The lead's instructions SHALL give a rule for an implementer's effort: `low` by default, `high` only after an earlier worker on the task failed a gate or stopped early because it skipped work, and `xhigh` only after a worker at `high` failed the same way. They SHALL say that pi-gui itself raises the implementer after a failed scenario check. They SHALL tell the lead to ask the user, not raise effort, when a worker was wrong despite full context.

#### Scenario: Low by default, and pi-gui raises it

- **WHEN** the Build section of the lead's instructions (`plugins/lifecycle/prompts/lead.md`) is read
- **THEN** it says the implementer's effort is `low` by default, no line gives `medium` as the default, and it says pi-gui runs the implementer at `high` after a failed scenario check at the gate into `pr` or `monitor` unless the user picked its effort

#### Scenario: High and xhigh only as escalation after skipped work

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says `high` is only for after an earlier worker failed a gate or stopped early because it skipped work, that `xhigh` is only for after a worker at `high` failed the same way, and it does not allow either for open design or difficulty up front

#### Scenario: Wrong despite full context goes to the user

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says that when a worker was wrong although it had full context, more effort will not help and the lead asks the user

#### Scenario: The old difficulty line is gone

- **WHEN** the lead's instructions are read
- **THEN** they no longer say "Choose the effort from the difficulty of the work"

### Requirement: Roles do not repeat check runs

The instructions SHALL NOT ask a role for a check run that proves nothing new. A change that touches only files under `openspec/` SHALL cause no run. The lead SHALL NOT ask a worker for scenario checks that a gate will run. The implementer SHALL run whole-repo suites once before it reports, and again only after a code change. The PR Babysitter SHALL run the scenario checks once after a code fix it pushes, and after no other push.

#### Scenario: A spec-only change causes no check run

- **WHEN** the rules that every role gets (`plugins/lifecycle/prompts/always.md`) are read
- **THEN** the rule on verifying says to run the checks that the role's instructions name after implementing, and, whatever those instructions say, to run no tests and no scenario checks because of a change that touches only files under `openspec/`

#### Scenario: The lead leaves the gate's checks to the gate

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** they say that the lead never, at any stage, asks a worker to run scenario checks that a gate will run
- **AND** they do not say that every check runs once more after review fixes

#### Scenario: The implementer runs whole-repo suites once

- **WHEN** the implementer's instructions (`plugins/lifecycle/prompts/implementer.md`) are read
- **THEN** the step after each scenario is to commit and push, with no run of the baseline checks
- **AND** whole-repo suites run once, after the last scenario passes and before the report to the lead, and again only if the code changed since that run

#### Scenario: The babysitter runs the scenario checks only after its code fix

- **WHEN** the PR Babysitter's instructions (`plugins/lifecycle/prompts/babysitter.md`) are read
- **THEN** they say to run the scenario checks once after a push that changes code, except the merge queue's update and an empty commit, and to run no checks after any other push

### Requirement: A failing test outside the task's own work runs at most twice

The instructions SHALL limit a failing test outside the task's own work to two runs in total on the same code, and a CI re-run by the babysitter or the merge queue counts as the second. A pass on the second run means flaky, a second failure means broken. A test that covers code the task changed SHALL be fixed in the task. Any other SHALL be reported to the lead and never fixed or skipped in the task's pull request, also when it fails in CI.

#### Scenario: Two runs tell flaky from broken

- **WHEN** the rules that every role gets are read
- **THEN** one rule says to run such a test at most twice in total on the same code, that a pass on the second run means flaky, and that a second failure means broken
- **AND** the same rule says to fix the test in this task when it covers code this task changed, and otherwise to report it to the lead as flaky or broken, to go on with the work, and never to skip it in this task's pull request

#### Scenario: The babysitter re-runs a failed CI job once

- **WHEN** the CI step of the PR Babysitter's instructions is read
- **THEN** it says to re-run the failed jobs for a failed test outside the task's own work only when the CI run is at its first attempt and the babysitter has not reported that test on the same code, and otherwise to start no other run
- **AND** it says that in the merge queue the babysitter does this only after the lead passes on the queue's message about the failure
- **AND** the step still leaves a failing optional check alone while the task is in the merge queue

#### Scenario: The lead has no unrelated broken test fixed in the task

- **WHEN** the lead's instructions on a task that the merge queue ejects are read
- **THEN** they say that a broken test that covers no code this task changed is an out-of-scope finding, and that the lead does not have it fixed in this task, also when the queue's message asks for a fix

### Requirement: A flaky test gets a backlog task without a card

In a project with a backlog, the lead's instructions SHALL make a reported flaky test the one exception to the out-of-scope card. The lead SHALL use the backlog task that exists for the test, or file one without asking the user. That task SHALL ask first for a separate change that skips the test, and then for the fix. The lead SHALL NOT start it.

#### Scenario: The lead finds or files the task for a flaky test

- **WHEN** the lead's backlog instructions (`plugins/lifecycle/prompts/lead-backlog.md`) are read
- **THEN** the line after the one on out-of-scope findings says that a flaky test is the exception and gets no card, to search the backlog for a task for that test, and to file one without asking the user when there is none
- **AND** the same line says that the task asks first for a separate change that skips the test with the test framework's standard skip or tag mechanism and a skip reason that names the task, then for the fix, and that the lead does not start it

### Requirement: The designer writes specs as concise behavioural contracts

The designer's instructions SHALL tell it to write specs as durable, concise behavioural contracts, not as descriptions of automated tests.

#### Scenario: The writing rules in the designer's instructions

- **WHEN** a designer gets its instructions
- **THEN** they ask for one observable behaviour per requirement, one coherent case per scenario, and AND only to extend the line before it
- **AND** they tell it to avoid arbitrary fixture values, exhaustive input permutations, internal call assertions and test commands, and to give exact limits only for real product or protocol constraints
- **AND** they tell it to define shared constraints once, to keep important edge cases without their test mechanics, and to prefer the smallest unambiguous specification
- **AND** they tell it to amend the underlying contract when it fixes a bug, not to append a regression test description

### Requirement: The designer prefers cheap checks and states their cost

Rule 2 of the shared rules SHALL show the cost line under each scenario check line. The designer instructions SHALL tell the designer to give every check a rough duration, to prefer one cheap check per behaviour, to let checks that share a slow setup share one run, and to mark a check expensive when it runs a device or appearance matrix, compares pixels or runs a full UI suite.

#### Scenario: The rules and the designer's instructions cover check cost

- **WHEN** `plugins/lifecycle/prompts/always.md` and `plugins/lifecycle/prompts/designer.md` are read
- **THEN** rule 2 of `always.md` contains "then one line per scenario, exactly `- <scenario name>: \`<command>\``, and right under it a cost line indented two spaces, exactly `(about <number> s|min|h)`, with `, expensive: <why>` before the closing bracket when the check is expensive."
- **AND** `designer.md` has the line "- Give every check a cost line with a rough duration, as rule 2 shows: `(about <number> s)`, or `min`, or `h`. Estimate it from the kind of check: a named unit test takes seconds, a run that launches an app or a simulator takes minutes. The design gate refuses a check without it."
- **AND** it has the line "- Prefer one cheap check per behaviour: a unit test over an end-to-end run, and one representative case over a matrix. Checks that share a slow setup, for example a simulator or app launch, share one run: map their scenarios to the same command."
- **AND** it has the line "- Mark a check expensive when it runs a device or appearance matrix, compares pixels or screenshots, or runs a full UI suite: write `expensive: <why>` after the duration in its cost line. The project can list more expensive checks under `expensiveChecks` in `openspec/lifecycle.json`. The approval card lists every expensive check first, and confirming the design approves them."

### Requirement: The lead can have a change tried before it joins the contract

The lead's instructions (`plugins/lifecycle/prompts/lead.md`) SHALL have a section "Try first" that holds in every stage from discuss to monitor. The lead SHALL start a prototype when the user says they want to try a change first. It SHALL propose one when the change can only be judged by seeing or feeling it. It SHALL NOT start or propose one for a clear fix or a bug report.

#### Scenario: A change of look gets a prototype offer

- **WHEN** the user asks for a change they can only judge by seeing it, in discuss or after they tried a build in review
- **THEN** the lead offers a prototype, starts it when the user accepts, and does not go back to design

#### Scenario: A wish to try first starts a prototype at once

- **WHEN** the user says in build that they want to try a change before deciding, and the implementer works on that part
- **THEN** the lead starts a prototype without a question, tells the implementer, and does not go back to design

#### Scenario: Clear fixes and bug reports get no prototype

- **WHEN** the user asks for a clear fix, such as another default value, or reports a crash
- **THEN** the lead neither offers nor starts a prototype

#### Scenario: The prototype starts from the task's latest work

- **WHEN** the lead starts a prototype
- **THEN** its thread is titled `Prototype: <short name>`, and it starts from the task's latest pushed commit from build onwards, and from the base branch in discuss and while the task has no pushed commit

### Requirement: The user decides what happens to a prototype

Until the user decides, the lead SHALL NOT go back to design for the change or move the task to its next stage, and the pull request SHALL NOT be able to merge. A task in the merge queue SHALL go back to review first. The user SHALL choose to keep, change or drop the prototype. Only a kept change joins the contract. A prototype branch SHALL never be merged.

#### Scenario: The user keeps the prototype

- **WHEN** a prototype is reported in review and the user picks "Keep it"
- **THEN** the lead goes back to design and gives the designer the change

#### Scenario: The user wants the prototype changed

- **WHEN** a prototype is reported in review and the user picks "Change it"
- **THEN** the lead starts another prototype on the same branch and does not go back to design

#### Scenario: The user drops the prototype

- **WHEN** a prototype is reported in review and the user picks "Drop it"
- **THEN** the lead does not go back to design and starts no other prototype

#### Scenario: An undecided prototype holds the merge

- **WHEN** the user wants to try a change first while the task waits in the merge queue, or a review ends with no findings while a prototype waits for the user's decision
- **THEN** in the queue, the lead takes the task out before it starts the prototype and tells the implementer to turn the pull request back into a draft; after the review, it does not have the change archived or the pull request marked ready, and the task stays in review, also when the merge is the lead's to decide

### Requirement: A prototype helper builds on its own branch

The helper instructions (`plugins/lifecycle/prompts/helper.md`) SHALL have a section "Prototype" for a prompt that starts with `Prototype:`. It SHALL let the helper commit in a clone in the scratch folder and push only the prototype branch. It SHALL forbid a change to the task's worktree or branch, a pull request and a merge, and SHALL ask for no spec and no new tests.

#### Scenario: A prototype leaves the task unchanged

- **WHEN** a helper builds a prototype for a task in review
- **THEN** the remote gains only the prototype branch, which starts at the task's latest commit; no spec or test is added; and the task's worktree, branches, approved spec and pull request stay as they were

#### Scenario: The user learns how to try the prototype

- **WHEN** the helper has built the prototype
- **THEN** it reports how to get the build, where it differs from what was asked or that it does not, and the shortcuts it took or that there were none

### Requirement: The lead sets a helper's model or effort only when the user asks

The lead's instructions SHALL say that `create_child_thread` takes `model` and `effort` for a helper, and that the lead gives them only when the user asks for them and leaves them out in every other case. They SHALL name `create_child_thread` among the tools that take `lead_decisions`.

#### Scenario: The lead's instructions cover helper settings

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** one line names `create_child_thread`, `model`, `effort` and a helper, and says to give them only when the user asks and to leave them out otherwise
- **AND** the line about "You decide" names `create_child_thread` as a tool that takes `lead_decisions`

### Requirement: The instructions make one-off work a task

The agents' instructions SHALL treat one-off work as a task in `tasks.md`, never as a requirement or a scenario. They SHALL say how a change is marked as having no specs, and that every change to product behaviour still needs a scenario.

#### Scenario: One-off work in the instructions

- **WHEN** the agents of a task get their instructions
- **THEN** all are told that one-off work is a task and not a scenario
- **AND** the designer is told how to mark a change without specs and to give the reason
- **AND** the implementer is told to do such tasks and report their results
- **AND** the lead is told to tell the user about a change without specs and its reason, and the reviewer is told that such tasks are part of done

### Requirement: The implementer makes its final pass with check_gate

The implementer's instructions SHALL tell it to make its final pass over the scenario checks in the build stage with `check_gate` into `pr`, not by hand, once every scenario passes and is pushed.

#### Scenario: The final pass goes through check_gate

- **WHEN** `plugins/lifecycle/prompts/implementer.md` is read
- **THEN** the line right after the one that starts with "- After each scenario passes:" says to make the final pass over the scenario checks in the build stage with `check_gate` and `stage: "pr"`, not by hand, when every scenario passes and is pushed, also when `tasks.md` asks for a final run of every check
- **AND** the same line says that the gate into `pr` then skips every check that passed on the same code, and to fix, commit, push and call `check_gate` again when something fails
