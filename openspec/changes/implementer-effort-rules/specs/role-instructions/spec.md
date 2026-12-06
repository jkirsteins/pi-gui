## ADDED Requirements

### Requirement: The implementer carries its work through

The implementer's instructions SHALL tell it to keep working until every scenario in its brief passes and is pushed, to stop early only when it cannot go on without the lead or before a risky step, and to report to the lead when it stops early. They SHALL tell it not to stop to confirm a plan or to ask a question it can answer itself.

#### Scenario: The implementer keeps working to the end

- **WHEN** the implementer's instructions (`plugins/lifecycle/prompts/implementer.md`) are read
- **THEN** they say to keep working until every scenario in the brief passes and is pushed, to stop early only when it cannot go on without the lead or before a risky step, and then to report to the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the implementer keeps working until its scenarios pass and stops early only to report to the lead"`

#### Scenario: The implementer does not stop to check in

- **WHEN** the implementer's instructions are read
- **THEN** they say not to stop to confirm a plan or to ask a question it can answer itself
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the implementer does not stop to confirm a plan or ask what it can answer itself"`

### Requirement: The lead chooses implementer effort by a rule

The lead's instructions SHALL give a rule for an implementer's effort: `medium` by default, `low` for mechanical work, `high` only after a worker at lower effort failed a gate or stopped early because it skipped work, or when the brief leaves real design decisions to the worker, and `xhigh` never on a first attempt. They SHALL tell the lead to ask the user, not raise effort, when a worker was wrong despite full context.

#### Scenario: Medium by default and low for mechanical work

- **WHEN** the Build section of the lead's instructions (`plugins/lifecycle/prompts/lead.md`) is read
- **THEN** it says the implementer's effort is `medium` by default, and `low` for mechanical work
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead starts implementers at medium and uses low for mechanical work"`

#### Scenario: High only for skipped work or open design, xhigh never first

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says `high` is only for a worker that failed a gate or stopped early because it skipped work, or for a brief that leaves real design decisions to the worker, and that `xhigh` is never used on a first attempt
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead uses high only after skipped work or for open design and never xhigh first"`

#### Scenario: Wrong despite full context goes to the user

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says that when a worker was wrong although it had full context, more effort will not help and the lead asks the user
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead asks the user instead of raising effort when a worker was wrong despite full context"`

#### Scenario: The old difficulty line is gone

- **WHEN** the lead's instructions are read
- **THEN** they no longer say "Choose the effort from the difficulty of the work"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead no longer chooses effort from difficulty alone"`

### Requirement: The lead states why effort is not medium

The lead's instructions SHALL tell the lead to state, in the brief, the reason for any implementer effort other than `medium`.

#### Scenario: A non-medium effort comes with a reason

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says that for any implementer effort other than `medium`, the brief states why
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead states in the brief why an effort is not medium"`
