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

### Requirement: Extra usage shows in the status line

The system SHALL show a lasting warning in the thread's status line while responses are billed to extra usage, and SHALL remove it when responses are counted against the plan again. The warning SHALL name the maker ("Anthropic" for `anthropic` and `claude-bridge`, "OpenAI" for `openai` and `openai-codex`, else the provider id) and the model's display name, or its id when the name is empty. The lifecycle plugin SHALL raise no notice for extra usage.

#### Scenario: Warning appears without a notice

- **WHEN** a thread on provider `anthropic` with model name "Claude Opus 5.5" gets a response billed to extra usage, and then a second one
- **THEN** the status reads "WARNING: Anthropic extra usage is being billed (Claude Opus 5.5)" and stays, and no notice is raised
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "a response billed to extra usage shows a lasting warning and raises no notice"`

#### Scenario: No warning on the plan

- **WHEN** responses are counted against the plan
- **THEN** no warning and no notice is shown
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "responses counted against the plan show no warning"`

#### Scenario: Warning clears without a notice

- **WHEN** a response counted against the plan follows one billed to extra usage
- **THEN** the warning status is removed and no notice is raised
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/usage-warning.test.ts "the warning clears when responses are counted against the plan again"`
