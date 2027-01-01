## MODIFIED Requirements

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
