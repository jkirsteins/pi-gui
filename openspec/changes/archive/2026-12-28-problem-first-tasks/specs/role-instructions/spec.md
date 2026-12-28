## ADDED Requirements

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

- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a ticket gives the lead the problem, not the solution"`

### Requirement: A task whose result is judged by eye is a Plan

The lead's instructions SHALL say that a task whose result is an asset, a text or a config value is a Plan, that the lead switches such a Spec task to a Plan in discuss, that the lead shows the user the result itself before the merge, and that no script or test checks the result. The designer's instructions SHALL say that in such a Plan task the verification is a look, with no script or test.

#### Scenario: The Task kind section and the designer's instructions hold the rule

- **WHEN** the "Task kind" section of `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/designer.md` are read
- **THEN** the "Task kind" section has this line, word for word:

```
- A task whose result is an asset, a text or a config value, such as an icon, a picture, copy or a document, is a Plan. The user judges such a result by looking at it, and no command can. When such a task is a Spec, call `switch_task_kind` with `kind: "plan"` in discuss. Before the merge, show the user the result itself in the thread: a screenshot, the picture as a markdown image with its absolute path, or the text. Have no script or test written that checks the result.
```

- **AND** `designer.md` has this line, word for word:

```
- In a Plan task whose result is an asset, a text or a config value, Verification is a look: name the picture or the text that the lead shows the user. Plan no script or test that checks the result.
```

- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a task whose result is judged by eye is a Plan with no check of the result"`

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
- A side remark of the user that your brief names as one becomes a task in `tasks.md` (in a Plan task, a line in the plan). It gets no requirement, no scenario and no check.
```

- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a side remark of the user gets no requirement, scenario or check"`

## MODIFIED Requirements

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

- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead challenges the named solution before any detail question"`

### Requirement: The designer cuts scope to the MVP and reports every cut

The designer's instructions SHALL limit scope to the user's confirmed understanding and the user's explicit words in the brief. A backlog task's description and acceptance criteria SHALL be context, not requirements. They SHALL tell the designer to leave out everything else without asking and to list every cut in its report. Above the size threshold, they SHALL ask for a `## Size` section in `design.md` with vertical epic slices.

#### Scenario: Scope, cuts and size in the designer's instructions

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** one line says binding scope is the user's confirmed understanding plus the user's explicit words in the brief, and that a backlog task's description and acceptance criteria are context, not requirements, because the lead challenged them in discuss
- **AND** the same line says to leave out, without asking, polish, extension points or hooks for later, redundant ways to do the same thing, cases nobody asked for, guards nobody asked for and the designer's own ideas, and to keep and flag a binding item that looks non-MVP
- **AND** one line says that above `SIZE_NOTE_THRESHOLD` scenarios (the constant in `plugins/lifecycle/src/gates.ts`) `design.md` gets a `## Size` section that justifies one change or proposes epic slices as backlog subtasks, that each slice ships something usable on its own and is not one layer, and that the user decides
- **AND** the report line says to list everything left out, one line each with the reason
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer cuts scope to the MVP, reports every cut and writes a size note above the size threshold"`
