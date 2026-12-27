## ADDED Requirements

### Requirement: The lead challenges the named solution before detail questions

The Discuss instructions SHALL tell the lead to separate the need from the solution the user named, and to compare it with the cheapest different one before any detail question. When the cheaper one meets the need, that choice SHALL be the first question, also when the lead or the workflow lead decides it; the summary SHALL then say who chose. The lead SHALL judge an alternative only against the need, accept the user's choice, and ask nothing extra for a small request.

#### Scenario: The Discuss section holds the challenge

- **WHEN** the Discuss section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it starts with these four bullets, word for word, as consecutive lines:

```
- Find the real problem first: the need, which is the situation and the pain today. Everything else in the request is the solution the user named. Platform, technology and look are part of that solution unless the user says why they need them. When the need is not plain, ask one "why". Split a request that holds several unrelated problems, and keep one problem per task.
- Challenge the named solution before any detail question. Read the code before you ask. Then find the cheapest different solution that meets the need: another kind of solution, not a smaller version of the same one. It can be an existing feature, a config change, no code at all, or another platform or technology. Compare the two on code to write, setup and admin work, and who can use it.
- When the cheaper one meets the need, make the choice between the two your first `ask_user` question, with your recommendation. It is a question of scope, not of how to build it. Never skip this question or make the choice only in the summary. When Other questions are yours to decide, call `ask_user` the same way and pass your decision. When you or the workflow lead made this choice, the summary says so, because the user has not seen the question. When there is no real alternative, or the request is so small that the other choice saves little work, such as a small bug fix or one new option, ask nothing extra: say it in the summary.
- Judge an alternative only against the need. Never reject it because the user asked for the named solution, because it lacks a feature of that solution, or because of an existing scaffold or an earlier plan. This also holds when the user raises an alternative later: compare it again, do not defend the plan. Once the user picks on a card, gives a reason or repeats the choice, accept it and move on.
```

- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead challenges the named solution before any detail question"`

## MODIFIED Requirements

### Requirement: The lead's prompts describe the understanding summary

The lead's instructions SHALL tell the lead, in Spec and Plan tasks, to pass a sectioned understanding summary as `understanding` when leaving discuss, and what to do after a no on the confirm card. The summary SHALL state the need, and compare the named solution with the cheapest different one. The instructions SHALL say the designer gets the confirmed summary word for word. The workflow lead's instructions SHALL say the card goes to the user in the workflow thread.

#### Scenario: Lead and workflow lead prompts describe the summary and its card

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** the Discuss section of `lead.md` contains "**Here's my understanding of what you want:**", "**Problem**", "**Requirements**", "**Simpler options considered**", "**MVP scope**", "Not changing:", "mermaid", "**Dropped or deferred**", "back when", "**Assumptions**", "**Backlog suggestions**", "**Validation**", "2 to 4", "no commands, file paths or scenario syntax", "not a second spec", "`understanding`", "Spec and Plan", "Does this capture what you want?", "Yes, that's right", "No, needs changes", "File a backlog task" and "call `set_stage` again"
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

### Requirement: The lead narrows the request and cuts it to an MVP in discuss

The lead's Discuss instructions SHALL tell the lead to find the real problem behind the request, to read the code before it asks, to cut scope to the smallest end-to-end slice and drop unproven concerns with the trigger that would bring them back, to offer at most 3 premortem concerns as backlog suggestions only, and to keep to a budget of about 5 questions, asked one at a time with a recommended option.

#### Scenario: The Discuss section gives the method

- **WHEN** the Discuss section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it contains "the real problem", "the situation and the pain", "one \"why\"", "Split a request", "Read the code before you ask", "an existing feature", "smallest end-to-end slice", "has this actually happened?", "the trigger that would bring it back", "premortem", "at most 3", "as backlog suggestions, not as scope", "only if the user agrees", "about 5 questions at most", "one at a time", "scope, security or the user experience", "never how to build it", "your recommended option first", "why the answer matters" and "list them under Assumptions"
- **AND** it does not contain "Find out what the user wants and why", "simpler path" or "as your own call"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead narrows the request, checks simpler options and cuts it to an MVP"`
