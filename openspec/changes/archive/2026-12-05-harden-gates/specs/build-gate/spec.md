## ADDED Requirements

### Requirement: The build gate needs something to check

The system SHALL refuse to leave the build stage when the task's change folder does not exist or has no scenarios.

#### Scenario: Missing or empty change

- **WHEN** the build gate runs for a change name that has no folder, or for a change without scenarios
- **THEN** the gate fails and says the change does not exist or has no scenarios
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build fails when the change folder is missing or has no scenarios"`

### Requirement: The approved spec is pinned

The system SHALL record a fingerprint of the change's delta specs when the user approves the design, and SHALL refuse to leave the build stage when the specs no longer match it. Files of the change outside its delta specs SHALL NOT affect the fingerprint.

#### Scenario: A check is weakened after approval

- **WHEN** a scenario's "Verified by" command is edited after the design was approved
- **THEN** the build gate fails and says the specs changed after approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build fails when the spec changed after the design was approved"`

#### Scenario: Ticking off tasks does not break the approval

- **WHEN** the change's tasks file is edited after approval
- **THEN** the fingerprint is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the spec fingerprint ignores files outside the delta specs"`

### Requirement: The pull request must be open

The system SHALL treat a closed or merged pull request as no pull request when checking that work is pushed.

#### Scenario: Closed pull request

- **WHEN** the branch's pull request is closed or merged
- **THEN** the pushed check fails and says the pull request is not open
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "a closed or merged pull request does not count as an open one"`
