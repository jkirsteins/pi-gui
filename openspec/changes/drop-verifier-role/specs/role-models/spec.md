## MODIFIED Requirements

### Requirement: Model by role

The system SHALL know exactly these roles: lead, implementer, reviewer and PR babysitter. It SHALL run the implementer role on `claude-bridge/claude-sonnet-5-5` and every other role (lead, reviewer, PR babysitter, gate check) on `claude-bridge/claude-opus-5-5`. Every role SHALL run through the `claude-bridge` provider, so usage counts against the Claude plan.

#### Scenario: Implementation runs on Sonnet and everything else on Opus

- **WHEN** the model for each role is looked up in the role table
- **THEN** the implementer resolves to `claude-sonnet-5-5` and every other role resolves to `claude-opus-5-5`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the implementer runs on Sonnet and every other role on Opus"`

#### Scenario: Every role uses the bridge

- **WHEN** the provider for each role is looked up in the role table
- **THEN** it is `claude-bridge` for every role
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "every role runs through the Claude Code bridge, so usage counts against the plan"`

#### Scenario: There is no verifier role

- **WHEN** the role list and the role table are read
- **THEN** the roles are exactly lead, implementer, reviewer and babysitter, and the role table has entries for those roles and the gate check only
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the roles are lead, implementer, reviewer and babysitter, with no verifier"`

## ADDED Requirements

### Requirement: A removed role is refused

The system SHALL refuse a brief that names the removed verifier role, and SHALL restore a thread whose saved role is no longer known as blocked, so it never becomes a lead and does no task work.

#### Scenario: A verifier brief is refused

- **WHEN** a brief starts with `Role: verifier | Effort: medium | Task: x`
- **THEN** the result is an error that names "verifier", and the thread that received it is blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a verifier brief is refused as an unknown role"`

#### Scenario: A saved verifier thread stays blocked

- **WHEN** a session holds the saved role `verifier` and the thread then receives a plain message
- **THEN** the restored assignment is blocked with an error that names "verifier", and after the plain message it is still blocked and not the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a thread that saved a removed role stays blocked and never becomes a lead"`
