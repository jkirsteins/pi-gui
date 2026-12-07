## MODIFIED Requirements

### Requirement: Model by role

The system SHALL know exactly these roles: lead, designer, implementer, reviewer and PR babysitter. It SHALL run the implementer role on `claude-bridge/claude-sonnet-5-5` and every other role (lead, designer, reviewer, PR babysitter, gate check) on `claude-bridge/claude-opus-5-5`. Every role SHALL run through the `claude-bridge` provider, so usage counts against the Claude plan.

#### Scenario: Implementation runs on Sonnet and everything else on Opus

- **WHEN** the model for each role, including the designer, is looked up in the role table
- **THEN** the implementer resolves to `claude-sonnet-5-5` and every other role resolves to `claude-opus-5-5`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the implementer runs on Sonnet and every other role on Opus"`

#### Scenario: Every role uses the bridge

- **WHEN** the provider for each role, including the designer, is looked up in the role table
- **THEN** it is `claude-bridge` for every role
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "every role runs through the Claude Code bridge, so usage counts against the plan"`

#### Scenario: There is no verifier role

- **WHEN** the role list and the role table are read
- **THEN** the roles are exactly lead, designer, implementer, reviewer and babysitter, there is no verifier, and the role table has entries for those roles and the gate check only
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the roles are lead, designer, implementer, reviewer and babysitter, with no verifier"`

## ADDED Requirements

### Requirement: A designer brief starts a designer

The system SHALL give a thread whose brief starts with `Role: designer | Effort: <effort> | Task: <task>` the designer role, name it `Designer: <task>`, run it on `claude-bridge/claude-opus-5-5` with effort high unless the brief chooses another, and give it the designer instructions.

#### Scenario: The designer defaults to Opus at high effort

- **WHEN** the designer role is resolved without an explicit effort
- **THEN** its model is `claude-opus-5-5` and its effort is `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the designer runs on Opus with high effort by default"`

#### Scenario: A designer thread is named and instructed as a designer

- **WHEN** a thread in an active task worktree receives the first message `Role: designer | Effort: high | Task: Fix x` followed by a brief
- **THEN** the thread is named `Designer: Fix x`, and its system prompt contains the designer instructions (`# Your role: designer`) and not the lead's
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/role-guard.test.ts "a designer brief makes a designer thread with the designer instructions"`
