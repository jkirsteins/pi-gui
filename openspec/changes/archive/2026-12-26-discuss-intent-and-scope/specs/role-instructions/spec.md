## MODIFIED Requirements

### Requirement: The lead's prompts describe the understanding summary

The lead's instructions SHALL tell the lead, in Spec and Plan tasks, to pass an understanding summary of a given sectioned shape as `understanding` when leaving discuss, and SHALL describe the confirm card and what to do after a no. They SHALL say the designer gets the confirmed summary word for word. The workflow lead's instructions SHALL say the card goes to the user in the workflow thread.

#### Scenario: Lead and workflow lead prompts describe the summary and its card

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** the Discuss section of `lead.md` contains "**Here's my understanding of what you want:**", "**Problem**", "**Requirements**", "**Simpler options considered**", "**MVP scope**", "Not changing:", "mermaid", "**Dropped or deferred**", "back when", "**Assumptions**", "**Backlog suggestions**", "**Validation**", "2 to 4", "no commands, file paths or scenario syntax", "not a second spec", "`understanding`", "Spec and Plan", "Does this capture what you want?", "Yes, that's right", "No, needs changes", "File a backlog task" and "call `set_stage` again"
- **AND** the Discuss section of `lead.md` does not contain "Why:"
- **AND** the Design section of `lead.md` contains "word for word", and `workflow-lead.md` contains "Does this capture what you want?"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead writes an understanding summary and the user confirms it on a card"`

## ADDED Requirements

### Requirement: The lead narrows the request and cuts it to an MVP in discuss

The lead's Discuss instructions SHALL tell the lead to find the real problem behind the request, to look for a simpler path in the code before building, to cut scope to the smallest end-to-end slice and drop unproven concerns with the trigger that would bring them back, to offer at most 3 premortem concerns as backlog suggestions only, and to keep to a budget of about 5 questions, asked one at a time with a recommended option.

#### Scenario: The Discuss section gives the method

- **WHEN** the Discuss section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it contains "the real problem", "the situation and the pain", "one \"why\"", "Split a request", "Read the code before you ask", "simpler path", "an existing feature", "as your own call", "smallest end-to-end slice", "has this actually happened?", "the trigger that would bring it back", "premortem", "at most 3", "as backlog suggestions, not as scope", "only if the user agrees", "about 5 questions at most", "one at a time", "scope, security or the user experience", "never how to build it", "your recommended option first", "why the answer matters" and "list them under Assumptions"
- **AND** it does not contain "Find out what the user wants and why"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead narrows the request, checks simpler options and cuts it to an MVP"`
