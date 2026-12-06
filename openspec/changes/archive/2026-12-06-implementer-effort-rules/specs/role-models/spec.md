## ADDED Requirements

### Requirement: A raised effort needs a reason

The system SHALL refuse a brief whose effort is above its role's default effort in the role table unless the brief's second line is `Reason: <text>` with non-empty text. A refused brief SHALL block the thread like any bad brief, with an error that names the effort and says to add a `Reason:` line. A brief at or below its role's default, or with no effort, SHALL need no reason.

#### Scenario: Raised effort without a reason is refused

- **WHEN** a thread receives `Role: implementer | Effort: high | Task: x` with no `Reason:` line after it
- **THEN** the thread is blocked with an error that names "high" and "Reason:"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a brief that raises effort without a reason is refused and blocks the thread"`

#### Scenario: Raised effort with a reason is accepted

- **WHEN** a thread receives `Role: implementer | Effort: high | Task: x` followed by the line `Reason: the first worker stopped before running the checks`
- **THEN** the thread is an implementer with effort `high` for task "x"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a brief that raises effort with a Reason line is accepted"`

#### Scenario: Default or lower effort needs no reason

- **WHEN** threads receive briefs with no `Reason:` line for an implementer at `medium`, an implementer at `low`, an implementer with no effort, and a reviewer at `high`
- **THEN** each thread gets its role, with effort `medium`, `low`, none and `high` respectively
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "an effort at or below the role's default needs no reason"`

#### Scenario: The threshold is each role's own default

- **WHEN** threads receive briefs with no `Reason:` line for a reviewer at `xhigh` and a babysitter at `high`
- **THEN** both threads are blocked with an error that names the effort
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "the reason is required above each role's own default"`

#### Scenario: An empty or misplaced reason does not count

- **WHEN** a brief for an implementer at `high` has an empty `Reason:` line after the header, or has its `Reason:` line only after a blank line or further down
- **THEN** the thread is blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "an empty or misplaced Reason line does not count"`

#### Scenario: A decorated reason line is read

- **WHEN** the `Reason:` line after the header of an implementer brief at `high` is wrapped in backticks, bold markers or after a quote mark
- **THEN** the thread is an implementer with effort `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a Reason line in backticks or bold is still read"`
