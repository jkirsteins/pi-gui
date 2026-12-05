# usage-warning Specification

## Purpose

Tells Claude plan usage apart from paid extra usage on every model response, and makes extra usage visible in the UI the moment it is billed, so it can never accumulate unnoticed.

## Requirements

### Requirement: Plan usage and extra usage are told apart

The system SHALL read Anthropic's plan-usage headers from a provider response and SHALL treat the response as extra usage when its usage claim is overage, or when the plan limit is reached while extra usage is allowed. A response counted against a plan window SHALL NOT be treated as extra usage, and a response without these headers SHALL say nothing.

#### Scenario: Counted against the plan

- **WHEN** a response's usage claim is the plan's seven-day window
- **THEN** it is not extra usage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage.test.ts "a response counted against the plan is not extra usage"`

#### Scenario: Overage claim

- **WHEN** a response's usage claim is overage
- **THEN** it is extra usage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage.test.ts "a response whose claim is overage is extra usage"`

#### Scenario: Plan limit reached with extra usage allowed

- **WHEN** the plan limit is reached and extra usage is allowed
- **THEN** it is extra usage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage.test.ts "a plan limit that is reached while extra usage is allowed means extra usage is paying"`

#### Scenario: Plan limit reached with extra usage off

- **WHEN** the plan limit is reached and extra usage is rejected
- **THEN** it is not extra usage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage.test.ts "a plan limit that is reached with extra usage off is not extra usage"`

#### Scenario: No usage headers

- **WHEN** a response carries no plan-usage headers
- **THEN** nothing is reported
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage.test.ts "a response without plan-usage headers says nothing"`

### Requirement: Extra usage is visible in the UI

The system SHALL show a lasting warning while responses are billed to extra usage, SHALL raise one notice naming the model when that starts, and SHALL remove the warning when responses are counted against the plan again.

#### Scenario: Warning appears

- **WHEN** a response is billed to extra usage
- **THEN** a warning status is shown and one error-level notice names the model
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "a response billed to extra usage shows a lasting warning and one notice naming the model"`

#### Scenario: Notice is not repeated

- **WHEN** a second response in a row is billed to extra usage
- **THEN** the warning stays and no second notice is raised
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "further extra-usage responses keep the warning without repeating the notice"`

#### Scenario: No warning on the plan

- **WHEN** responses are counted against the plan
- **THEN** no warning and no notice is shown
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "responses counted against the plan show no warning"`

#### Scenario: Warning clears

- **WHEN** a response counted against the plan follows one billed to extra usage
- **THEN** the warning status is removed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "the warning clears when responses are counted against the plan again"`

### Requirement: The warning leads the status line

The system SHALL show a thread's stage and its extra-usage warning in one status line with the warning first, SHALL show the stage alone when there is no warning, and SHALL keep each thread's status line separate.

#### Scenario: Warning before stage

- **WHEN** a thread in the build stage is billed extra usage
- **THEN** its status line reads the warning, then the stage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/dock.test.ts "a warning is put in front of the stage, so it is the first thing in the status line"`

#### Scenario: Stage alone

- **WHEN** a thread has a stage and no warning
- **THEN** its status line is the stage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/dock.test.ts "the status line shows the stage when nothing is wrong"`

#### Scenario: Warning without a stage

- **WHEN** a thread outside a task is billed extra usage
- **THEN** its status line is the warning
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/dock.test.ts "a warning shows even when the thread has no stage"`

#### Scenario: Cleared warning and separate threads

- **WHEN** the warning is cleared
- **THEN** the stage remains, and another thread's status line is unaffected
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/dock.test.ts "clearing the warning leaves the stage, and threads do not share state"`
