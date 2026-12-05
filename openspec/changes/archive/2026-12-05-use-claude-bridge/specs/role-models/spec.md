## MODIFIED Requirements

### Requirement: Model by role

The system SHALL run the implementer role on `claude-bridge/claude-sonnet-5-5` and every other role (lead, verifier, reviewer, PR babysitter, gate check) on `claude-bridge/claude-opus-5-5`. Every role SHALL run through the `claude-bridge` provider, so usage counts against the Claude plan.

#### Scenario: Implementation runs on Sonnet and everything else on Opus

- **WHEN** the model for each role is looked up in the role table
- **THEN** the implementer resolves to `claude-sonnet-5-5` and every other role resolves to `claude-opus-5-5`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the implementer runs on Sonnet and every other role on Opus"`

#### Scenario: Every role uses the bridge

- **WHEN** the provider for each role is looked up in the role table
- **THEN** it is `claude-bridge` for every role
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "every role runs through the Claude Code bridge, so usage counts against the plan"`
