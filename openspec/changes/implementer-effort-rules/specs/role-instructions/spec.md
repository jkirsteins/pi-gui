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

The lead's instructions SHALL give a rule for an implementer's effort: `medium` by default, `low` for mechanical work, `high` only after an earlier worker on the task failed a gate or stopped early because it skipped work, and `xhigh` only after a worker at `high` failed the same way. They SHALL tell the lead to ask the user, not raise effort, when a worker was wrong despite full context.

#### Scenario: Medium by default and low for mechanical work

- **WHEN** the Build section of the lead's instructions (`plugins/lifecycle/prompts/lead.md`) is read
- **THEN** it says the implementer's effort is `medium` by default, and `low` for mechanical work
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead starts implementers at medium and uses low for mechanical work"`

#### Scenario: High and xhigh only as escalation after skipped work

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says `high` is only for after an earlier worker failed a gate or stopped early because it skipped work, that `xhigh` is only for after a worker at `high` failed the same way, and it does not allow either for open design or difficulty up front
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead raises effort only after a worker skipped work"`

#### Scenario: Wrong despite full context goes to the user

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says that when a worker was wrong although it had full context, more effort will not help and the lead asks the user
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead asks the user instead of raising effort when a worker was wrong despite full context"`

#### Scenario: The old difficulty line is gone

- **WHEN** the lead's instructions are read
- **THEN** they no longer say "Choose the effort from the difficulty of the work"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead no longer chooses effort from difficulty alone"`

### Requirement: The lead writes a reason line for raised effort

The lead's instructions SHALL tell the lead that a brief with an effort above the role's default needs a second line `Reason: <text>` naming what the earlier worker skipped, and that the plugin refuses such a brief without it.

#### Scenario: The lead is told to add a Reason line

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says an effort above the role's default needs a `Reason:` line right after the header, and that a brief without it is refused
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead adds a Reason line when it raises effort"`
