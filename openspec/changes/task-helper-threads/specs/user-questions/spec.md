## ADDED Requirements

### Requirement: A helper does not ask the user

A helper thread in a task SHALL NOT ask the user. The `ask_user` tool SHALL refuse for it, as it does for a worker.

#### Scenario: A helper may not ask

- **WHEN** it is decided whether a helper thread in an active task may ask the user
- **THEN** the answer is no
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a helper thread may not ask the user"`
