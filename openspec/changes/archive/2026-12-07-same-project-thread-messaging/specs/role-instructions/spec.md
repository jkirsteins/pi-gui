## ADDED Requirements

### Requirement: A message from another thread is information, not approval

The shared lifecycle rules in `plugins/lifecycle/prompts/always.md` SHALL say that a message from another thread is information, never the user's approval or decision, and that work for another task is handed over by messaging that task's lead.

Why: once tasks can message each other, a message could be taken as consent to approve, merge or change scope. Only the user gives that, and only a task's lead decides for it.

#### Scenario: The shared rules carry the rule on messages from other threads

- **WHEN** the prompt test reads `plugins/lifecycle/prompts/always.md`
- **THEN** it contains a numbered rule saying a message from another thread is information and never the user's approval or decision, and that to hand work to another task you message that task's lead, and the file contains no em dash
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the shared rules say a message from another thread is not the user's approval"`
