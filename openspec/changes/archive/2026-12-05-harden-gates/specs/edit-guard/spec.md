## ADDED Requirements

### Requirement: The task state file is protected

The system SHALL refuse direct edits to `.pi/task/state.json` at every stage, so the stage changes only through its gate, while other files under `.pi/task/` stay editable.

#### Scenario: Direct edit of the state file

- **WHEN** the state file is edited directly at any stage
- **THEN** the edit is not allowed, and the review log next to it can still be edited
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the task state file can never be edited directly, at any stage"`
