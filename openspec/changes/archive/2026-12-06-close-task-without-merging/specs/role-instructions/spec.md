## ADDED Requirements

### Requirement: The lead closes a task without merging only when the user decides it

The lead's instructions SHALL say that when the user decides to drop the task without merging, the lead closes the task's pull request if one is open, with `gh pr close`, and then calls `set_stage` with `stage: "done"`, `outcome: "closed"` and the reason. They SHALL say the lead never does this on its own initiative or to get past a failing gate.

#### Scenario: Close instructions in the lead prompt

- **WHEN** the lead's instructions are read
- **THEN** they contain `outcome: "closed"`, `gh pr close`, the phrase "only when the user decides" and the phrase "never to get past a failing gate"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead closes a task without merging only when the user decides it"`
