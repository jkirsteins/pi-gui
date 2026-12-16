## MODIFIED Requirements

### Requirement: The Task state section lists the workers

The Task state message the plugin gives every task thread SHALL list each recorded worker by role and session id, and SHALL say when there are none yet.

#### Scenario: Workers listed

- **WHEN** a task has a recorded implementer and reviewer and the lead starts a turn
- **THEN** the lead's Task state message contains a line per worker naming its role and session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "the Task state section lists the task's workers"`

#### Scenario: No workers yet

- **WHEN** a task has no recorded workers and the lead starts a turn
- **THEN** the lead's Task state message says there are no worker threads yet
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "the Task state section says when there are no workers"`
