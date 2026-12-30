## REMOVED Requirements

### Requirement: The lead chooses implementer effort by a rule

**Reason**: The default is now low, and pi-gui raises the effort after a failed scenario check.
**Migration**: "The lead starts the implementer at low effort" replaces it and keeps its rules for `high`, `xhigh` and a worker that was wrong.

## ADDED Requirements

### Requirement: The lead starts the implementer at low effort

The lead's instructions SHALL give a rule for an implementer's effort: `low` by default, `high` only after an earlier worker on the task failed a gate or stopped early because it skipped work, and `xhigh` only after a worker at `high` failed the same way. They SHALL say that pi-gui itself raises the implementer after a failed scenario check. They SHALL tell the lead to ask the user, not raise effort, when a worker was wrong despite full context.

#### Scenario: Low by default, and pi-gui raises it

- **WHEN** the Build section of the lead's instructions (`plugins/lifecycle/prompts/lead.md`) is read
- **THEN** it says the implementer's effort is `low` by default, no line gives `medium` as the default, and it says pi-gui runs the implementer at `high` after a failed scenario check at the gate into `pr` or `monitor` unless the user picked its effort

#### Scenario: High and xhigh only as escalation after skipped work

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says `high` is only for after an earlier worker failed a gate or stopped early because it skipped work, that `xhigh` is only for after a worker at `high` failed the same way, and it does not allow either for open design or difficulty up front

#### Scenario: Wrong despite full context goes to the user

- **WHEN** the Build section of the lead's instructions is read
- **THEN** it says that when a worker was wrong although it had full context, more effort will not help and the lead asks the user

#### Scenario: The old difficulty line is gone

- **WHEN** the lead's instructions are read
- **THEN** they no longer say "Choose the effort from the difficulty of the work"
