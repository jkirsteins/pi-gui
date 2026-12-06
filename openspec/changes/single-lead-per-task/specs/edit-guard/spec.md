## MODIFIED Requirements

### Requirement: The task state file is protected

The system SHALL refuse direct edits to `.pi/task/state.json`, `.pi/task/workers.json` and `.pi/task/lead.json` at every stage, so the stage changes only through its gate and the worker and lead records change only through the plugin, while other files under `.pi/task/` stay editable.

#### Scenario: Direct edit of the state file

- **WHEN** the state file is edited directly at any stage
- **THEN** the edit is not allowed, and the review log next to it can still be edited
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the task state file can never be edited directly, at any stage"`

#### Scenario: Direct edit of the worker record

- **WHEN** `.pi/task/workers.json` is edited directly at any stage
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the worker record can never be edited directly, at any stage"`

#### Scenario: Direct edit of the lead record

- **WHEN** `.pi/task/lead.json` is edited directly at any stage
- **THEN** the edit is not allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/guard.test.ts "the lead record can never be edited directly, at any stage"`
