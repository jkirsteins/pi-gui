# Reopened thread returns to its chosen model - tasks

- [x] 1.1 Driver test first: a thread whose session has a reply from `anthropic/claude-opus-5-5` after its model change to `ext-id/model-e` came back as `anthropic/claude-opus-5-5`.
- [x] 1.2 `session-supervisor.ts`: the reopen path takes the last model change, and records it again when the last reply came from another model.
