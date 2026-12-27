## ADDED Requirements

### Requirement: The lead challenges the named solution before detail questions

The lead's Discuss instructions SHALL tell the lead to separate the need from the solution the user named, and to compare that solution with the cheapest different one before any detail question. When the cheaper one meets the need, they SHALL make the choice the lead's first question. They SHALL tell the lead to judge an alternative only against the need, to accept the user's choice, and to ask nothing extra for a small request.

#### Scenario: The Discuss section holds the challenge

- **WHEN** the Discuss section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it contains "Platform, technology and look are part of that solution unless the user says why they need them", "before any detail question", "the cheapest different solution that meets the need", "code to write, setup and admin work, and who can use it", "your first `ask_user` question", "ask nothing extra", "Judge an alternative only against the need", "an existing scaffold or an earlier plan", "when the user raises an alternative later" and "accept it and move on"
- **AND** "Challenge the named solution" comes before "Cut scope to the smallest" and before "Ask about 5 questions at most"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead challenges the named solution before any detail question"`

## MODIFIED Requirements

### Requirement: The lead's prompts describe the understanding summary

The lead's instructions SHALL tell the lead, in Spec and Plan tasks, to pass a sectioned understanding summary as `understanding` when leaving discuss, and what to do after a no on the confirm card. The summary SHALL state the need, and compare the named solution with the cheapest different one. The instructions SHALL say the designer gets the confirmed summary word for word. The workflow lead's instructions SHALL say the card goes to the user in the workflow thread.

#### Scenario: Lead and workflow lead prompts describe the summary and its card

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** the Discuss section of `lead.md` contains "**Here's my understanding of what you want:**", "**Problem**", "**Requirements**", "**Simpler options considered**", "**MVP scope**", "Not changing:", "mermaid", "**Dropped or deferred**", "back when", "**Assumptions**", "**Backlog suggestions**", "**Validation**", "2 to 4", "no commands, file paths or scenario syntax", "not a second spec", "`understanding`", "Spec and Plan", "Does this capture what you want?", "Yes, that's right", "No, needs changes", "File a backlog task" and "call `set_stage` again"
- **AND** the text between "**Problem**" and "**Requirements**" contains "The need:", and the text between "**Simpler options considered**" and "**MVP scope**" contains "The solution the user named", "The cheapest different solution" and "why it wins against the problem"
- **AND** the Discuss section of `lead.md` does not contain "Why:"
- **AND** the Design section of `lead.md` contains "word for word", and `workflow-lead.md` contains "Does this capture what you want?"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead writes an understanding summary and the user confirms it on a card"`

### Requirement: The lead narrows the request and cuts it to an MVP in discuss

The lead's Discuss instructions SHALL tell the lead to find the real problem behind the request, to read the code before it asks, to cut scope to the smallest end-to-end slice and drop unproven concerns with the trigger that would bring them back, to offer at most 3 premortem concerns as backlog suggestions only, and to keep to a budget of about 5 questions, asked one at a time with a recommended option.

#### Scenario: The Discuss section gives the method

- **WHEN** the Discuss section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it contains "the real problem", "the situation and the pain", "one \"why\"", "Split a request", "Read the code before you ask", "an existing feature", "smallest end-to-end slice", "has this actually happened?", "the trigger that would bring it back", "premortem", "at most 3", "as backlog suggestions, not as scope", "only if the user agrees", "about 5 questions at most", "one at a time", "scope, security or the user experience", "never how to build it", "your recommended option first", "why the answer matters" and "list them under Assumptions"
- **AND** it does not contain "Find out what the user wants and why" or "simpler path"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead narrows the request, checks simpler options and cuts it to an MVP"`
