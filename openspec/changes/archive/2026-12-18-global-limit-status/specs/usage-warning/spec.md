## REMOVED Requirements

### Requirement: Extra usage is visible in the UI

**Reason**: Each lifecycle thread raised its own extra-usage notice, so several lead threads sent several notifications. The app-wide limit status (`provider-limit-status`) now raises the one notification.
**Migration**: The status line warning stays, under the requirement "Extra usage shows in the status line".

## ADDED Requirements

### Requirement: Extra usage shows in the status line

The system SHALL show a lasting warning in the thread's status line while responses are billed to extra usage, and SHALL remove it when responses are counted against the plan again. The lifecycle plugin SHALL raise no notice for extra usage.

#### Scenario: Warning appears without a notice

- **WHEN** a response is billed to extra usage, and then a second one is
- **THEN** a warning status is shown and stays, and no notice is raised
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "a response billed to extra usage shows a lasting warning and raises no notice"`

#### Scenario: No warning on the plan

- **WHEN** responses are counted against the plan
- **THEN** no warning and no notice is shown
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "responses counted against the plan show no warning"`

#### Scenario: Warning clears without a notice

- **WHEN** a response counted against the plan follows one billed to extra usage
- **THEN** the warning status is removed and no notice is raised
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "the warning clears when responses are counted against the plan again"`
