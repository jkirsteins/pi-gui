## ADDED Requirements

### Requirement: Role models and default efforts

The role table SHALL hold exactly the lead, designer, implementer, reviewer, babysitter and gate. Lead, designer and gate SHALL run on `claude-bridge/claude-opus-5-5` at medium. Implementer and babysitter SHALL run on `claude-bridge/claude-sonnet-5-5` at medium. The reviewer SHALL run on `openai-codex/gpt-6.2-sol` at high. A brief's effort SHALL replace the default effort but never the model.

#### Scenario: The designer and the lead default to Opus at medium

- **WHEN** the designer and the lead are resolved without an explicit effort, and the designer is resolved with effort `high`
- **THEN** both resolve to provider `claude-bridge`, model `claude-opus-5-5` and effort `medium`, and the designer at `high` resolves to `claude-opus-5-5` with effort `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the designer and the lead run on Opus at medium by default"`

#### Scenario: The babysitter runs on Sonnet and the other roles keep their models

- **WHEN** the role table is read and every role in it is resolved without an explicit effort
- **THEN** the table has exactly the entries lead, designer, implementer, reviewer, babysitter and gate; the babysitter and the implementer resolve to provider `claude-bridge`, model `claude-sonnet-5-5` and effort `medium`; the gate resolves to `claude-bridge`, `claude-opus-5-5` and `medium`; and the reviewer resolves to `openai-codex`, `gpt-6.2-sol` and `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the babysitter runs on Sonnet at medium and the other roles keep their models"`

### Requirement: A designer brief starts a designer at medium by default

The system SHALL give a thread whose brief starts with `Role: designer | Effort: <effort> | Task: <task>` the designer role, name it `Designer: <task>`, give it the designer instructions, and run it on `claude-bridge/claude-opus-5-5` at medium effort unless the brief chooses another. A designer brief above medium SHALL need a `Reason:` line right after the header, as for any raised effort.

#### Scenario: A designer at high needs a reason

- **WHEN** threads receive `Role: designer | Effort: high | Task: x` with no `Reason:` line, the same header followed by the line `Reason: the design touches every role and the gate`, and `Role: designer | Effort: medium | Task: x` with no `Reason:` line
- **THEN** the first thread is blocked with an error that names "high" and "Reason:", the second is a designer with effort `high` for task "x", and the third is a designer with effort `medium` for task "x"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a designer brief at high needs a Reason line and a designer at medium does not"`

## REMOVED Requirements

### Requirement: Effort defaults and choice

**Reason**: Its scenario said the lead defaults to high effort. OpenSpec cannot rename one scenario inside a modified requirement.

**Migration**: Replaced by "Role models and default efforts". Its scenario now also checks that a chosen effort keeps the model.

### Requirement: A designer brief starts a designer

**Reason**: Its scenario said the designer defaults to high effort.

**Migration**: Replaced by "A designer brief starts a designer at medium by default". The naming test `a designer brief makes a designer thread with the designer instructions` in `role-guard.test.ts` stays and runs in the suite, but it is no longer a spec scenario.

### Requirement: Model and provider by role

**Reason**: Its scenario said the babysitter runs on Opus.

**Migration**: Replaced by "Role models and default efforts". Its babysitter scenario also checks the providers and the exact set of roles.
