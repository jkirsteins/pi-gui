## ADDED Requirements

### Requirement: The designer gets the confirmed understanding word for word

When the task state holds an `understanding`, the system prompt of a designer thread of that task SHALL contain a section headed `# The user's confirmed understanding` that holds the stored text exactly, on every run.

#### Scenario: The designer's system prompt carries the stored text

- **WHEN** a designer thread starts a run in a task whose state holds an `understanding` with several lines and a Mermaid block
- **THEN** its system prompt contains the heading `# The user's confirmed understanding` followed later by the stored text, unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/understanding.test.ts "the designer's system prompt carries the confirmed understanding word for word"`

### Requirement: The lead's prompts describe the understanding summary

The lead's instructions SHALL tell the lead, in Spec and Plan tasks, to pass an understanding summary of a given shape as `understanding` when leaving discuss, and SHALL describe the confirm card and what to do after a no. They SHALL say the designer gets the confirmed summary word for word. The workflow lead's instructions SHALL say the card goes to the user in the workflow thread.

#### Scenario: Lead and workflow lead prompts describe the summary and its card

- **WHEN** the prompt files `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** the Discuss section of `lead.md` contains "**Here's my understanding of what you want:**", "Not changing:", "Why:", "mermaid", "**Validation**", "3 to 5", "2 to 4", "no commands, file paths or scenario syntax", "`understanding`", "Spec and Plan", "Does this capture what you want?", "Yes, that's right", "No, needs changes", "File a backlog task" and "call `set_stage` again"; the Design section of `lead.md` contains "word for word"; and `workflow-lead.md` contains "Does this capture what you want?"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead writes an understanding summary and the user confirms it on a card"`
