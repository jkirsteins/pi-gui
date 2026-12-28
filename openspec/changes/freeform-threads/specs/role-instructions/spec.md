## MODIFIED Requirements

### Requirement: Designer instructions

The plugin SHALL have designer instructions (`plugins/lifecycle/prompts/designer.md`) that tell the designer to test assumptions in spikes, write the change with every scenario's check, keep to `openspec/` without committing, pass `check_gate` for build, and take questions to the lead instead of guessing. They SHALL tell the designer to write `design.md` with a `## Review bar` section that says what the checks prove and what they leave out.

#### Scenario: The designer's instructions cover its whole job

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it starts with `# Your role: designer` and covers spikes outside the worktree, the OpenSpec CLI, the "Verified by" line, editing only `openspec/`, not committing, `check_gate` for build, questions to the lead, and reporting with `send_message_to_thread`
- **AND** one line says that `design.md` has a `## Review bar` section, which says what the scenario checks prove and what they leave out, that what they leave out is an accepted risk, and that the user approves the bar with the design
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer instructions cover spikes, verified-by lines, check_gate build and reporting to the lead"`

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
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer checks each review finding and writes a decision-complete fix plan"`

### Requirement: The implementer follows the designer's review fix plan

The implementer's instructions SHALL tell it to make review fixes by the designer's plan, one finding at a time with its test first. It SHALL choose no other approach, and SHALL report to the lead when the plan does not work.

#### Scenario: Implementer review fix instructions

- **WHEN** `plugins/lifecycle/prompts/implementer.md` is read
- **THEN** one line says review fixes follow the designer's plan in the `Review fix round <N>` section the brief names, one finding at a time with its test first
- **AND** the same line says not to choose another approach, to report to the lead when the plan does not work, and to commit `tasks.md` with the fix
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the implementer follows the designer's review fix plan"`

### Requirement: The designer writes a minimum contract in simplified technical English

The designer's instructions SHALL tell it to write the minimum viable contract: the fewest requirements and scenarios that cover the change, and one test per behaviour. They SHALL tell it to write everything it produces in simplified technical English. This covers the proposal, the design, the tasks, and the specs and their scenarios.

#### Scenario: The writing rules in the designer's instructions

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** one line says to write the minimum viable contract with the fewest requirements and scenarios, one scenario per behaviour and not one per sentence of a prompt
- **AND** the same line says to merge scenarios that check the same behaviour, to add no scenario for behaviour that is already covered or for a guard nobody asked for, and to give each behaviour one test, not a unit test plus a thread-level test of the same rule
- **AND** another line says to write everything in simplified technical English, names the proposal, the design, the tasks, the specs and the scenarios, and asks for short sentences, common words, one idea per sentence and the active voice
- **AND** that line says never to use em dashes and to use only characters you can type on a standard keyboard, and the file contains no em dash character
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer writes a minimum viable contract in simplified technical English"`

### Requirement: Review fixes are amended in review and re-checked at monitor

The designer's instructions SHALL say that fixing tests or code so a check passes is not a contract change, and that the designer edits a changed contract in review. The lead's instructions SHALL keep the task in review, call `amend_contract` after the fixes are pushed, and say the pr and monitor gates skip a check that passed on the same code.

#### Scenario: Amend in review and re-check at monitor in both prompts

- **WHEN** the Review section of `plugins/lifecycle/prompts/lead.md` and the "Review findings" section of `plugins/lifecycle/prompts/designer.md` are read
- **THEN** one line of the designer's section says that fixing a test, adding a regression test, or changing code so a check passes is not a contract change, as long as every scenario's text and its `Verified by` command stay the same
- **AND** one line of the designer's section says that when a fix changes what a scenario says, the designer edits the delta specs in the review stage, gives every new or changed scenario a "Verified by" line, reports each added, removed or reworded scenario to the lead, and that the task does not go back to design
- **AND** one line of the lead's section says the task stays in review and does not go back to design, says to call `amend_contract` with a `reason` after the implementer reports the fixes pushed and before the second pass, and says it stays the same fix round
- **AND** one line of the lead's section says that the `set_stage` call with `stage: "monitor"` runs every scenario check on the final code, skips a check that already passed on the same code, and that a failing check goes to the implementer before `set_stage` with `stage: "monitor"` is called again
- **AND** the PR section of the lead's instructions says the `set_stage` call with `stage: "pr"` runs every check and that a check that already passed on the same code is not run again, and no longer says it "re-runs every check"
- **AND** neither file contains "Send the implementer the fixes only after the user approves the changed contract" or "The lead takes the task back to design"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "review fixes are amended in review and re-checked at monitor"`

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
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer, the lead and the designer state the same blocking rules"`

### Requirement: The lead's prompts describe the understanding summary

The lead's instructions SHALL tell the lead to pass a sectioned understanding summary as `understanding` when leaving discuss, and what to do after a no on the confirm card. The summary SHALL state the need, and compare the named solution with the cheapest different one. The instructions SHALL say the designer gets the confirmed summary word for word. The workflow lead's instructions SHALL say the card goes to the user in the workflow thread.

#### Scenario: Lead and workflow lead prompts describe the summary and its card

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** the Discuss section of `lead.md` contains "**Here's my understanding of what you want:**", "**Problem**", "**Requirements**", "**Simpler options considered**", "**MVP scope**", "Not changing:", "mermaid", "**Dropped or deferred**", "back when", "**Assumptions**", "**Backlog suggestions**", "**Validation**", "2 to 4", "no commands, file paths or scenario syntax", "not a second spec", "`understanding`", "Does this capture what you want?", "Yes, that's right", "No, needs changes", "File a backlog task" and "call `set_stage` again"
- **AND** its Problem and Simpler options sections are these, word for word, with nothing added:

```
**Problem**
For <who it is for>. <The need: the situation and the pain today, in one or two sentences. Not "there is no <the solution>".>
```

```
**Simpler options considered**
- <Only when the user did not make this choice: "I chose <this> over <that>. You can still pick <that>.">
- <The solution the user named: its code, its setup and admin work, and who can use it>
- <The cheapest different solution: the same three points>
- <The chosen one, and why it wins against the problem, not against the features of the named solution>
```

- **AND** the Discuss section of `lead.md` does not contain "Why:"
- **AND** the Design section of `lead.md` contains "word for word", and `workflow-lead.md` contains "Does this capture what you want?"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead writes an understanding summary and the user confirms it on a card"`

### Requirement: A side remark of the user gets no contract of its own

The instructions SHALL tell the lead to do a side remark of the user the cheapest way, with one line under MVP scope and no requirement, scenario or check unless the user asks to protect it. They SHALL tell the designer to make such a remark a task, with no requirement, scenario or check.

#### Scenario: The lead's and the designer's instructions hold the rule

- **WHEN** the Discuss section of `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/designer.md` are read
- **THEN** the Discuss section has this line, word for word:

```
- A side remark from the user, such as "keep the drafts in the codebase", is done the cheapest way that does what they said. Give it one line under MVP scope. It gets no requirement, no scenario and no check of its own unless the user asks to protect it. Say so in the designer's brief.
```

- **AND** `designer.md` has this line, word for word:

```
- A side remark of the user that your brief names as one becomes a task in `tasks.md`. It gets no requirement, no scenario and no check.
```

- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a side remark of the user gets no requirement, scenario or check"`

## ADDED Requirements

### Requirement: The instructions know one kind of task

The lifecycle's instructions SHALL describe one kind of task: its contract is an OpenSpec change whose scenarios are the acceptance criteria. No prompt file SHALL mention a Plan task, a Spec task, a plan file, a task kind or `switch_task_kind`. The babysitter SHALL re-run the scenarios' checks after a push. `backlog.md`, which every thread with a backlog gets, SHALL hold no lifecycle step. `passive.md` SHALL NOT exist.

#### Scenario: No prompt mentions Plan or a task kind

- **WHEN** every file in `plugins/lifecycle/prompts/` is read
- **THEN** no file contains "Plan task", "Spec task", "Spec and Plan", "plan file", "plan approval card", "Task kind", "Kind:", "its kind" or "switch_task_kind", and the folder has no `passive.md`
- **AND** rule 1 of `always.md` contains "OpenSpec change", "`openspec/changes/<name>/`" and "acceptance criteria", and rule 4 still says "The designer edits only files under `openspec/`"
- **AND** `babysitter.md` has a line that contains "re-run the scenarios'", `backlog.md` contains none of `set_stage`, `backlog_task` and "OpenSpec change", and `lead-backlog.md` has a line that contains "change name"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the prompts know one kind of task and no Plan"`

## REMOVED Requirements

### Requirement: The shared rules describe both kinds of task

**Reason**: Plan is removed. A lifecycle task is always what a Spec task was.

**Migration**: None. Light work runs as a Freeform thread (capability `thread-process`), which has no lifecycle instructions.

### Requirement: The lead knows when Plan fits and respects the user's choice

**Reason**: Plan is removed. A lifecycle task is always what a Spec task was.

**Migration**: None. Light work runs as a Freeform thread (capability `thread-process`), which has no lifecycle instructions.

### Requirement: The lead runs a Plan task like a plan mode

**Reason**: Plan is removed. A lifecycle task is always what a Spec task was.

**Migration**: None. Light work runs as a Freeform thread (capability `thread-process`), which has no lifecycle instructions.

### Requirement: The designer writes the plan in a Plan task

**Reason**: Plan is removed. A lifecycle task is always what a Spec task was.

**Migration**: None. Light work runs as a Freeform thread (capability `thread-process`), which has no lifecycle instructions.

### Requirement: The implementer follows the plan in a Plan task

**Reason**: Plan is removed. A lifecycle task is always what a Spec task was.

**Migration**: None. Light work runs as a Freeform thread (capability `thread-process`), which has no lifecycle instructions.

### Requirement: The reviewer reviews a Plan task against its plan

**Reason**: Plan is removed. A lifecycle task is always what a Spec task was.

**Migration**: None. Light work runs as a Freeform thread (capability `thread-process`), which has no lifecycle instructions.

### Requirement: The babysitter and the backlog do not assume an OpenSpec change

**Reason**: Plan is removed. A lifecycle task is always what a Spec task was.

**Migration**: None. Light work runs as a Freeform thread (capability `thread-process`), which has no lifecycle instructions.

### Requirement: A task whose result is judged by eye is a Plan

**Reason**: Plan is removed. A lifecycle task is always what a Spec task was.

**Migration**: None. Light work runs as a Freeform thread (capability `thread-process`), which has no lifecycle instructions.

