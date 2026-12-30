## MODIFIED Requirements

### Requirement: Role models and default efforts

The role table SHALL hold exactly the lead, designer, implementer, reviewer, babysitter and gate. Lead and designer SHALL run on `claude-bridge/claude-opus-5-6` at medium. The implementer SHALL run on `claude-bridge/claude-sonnet-5-6` at low, and the babysitter on the same model at medium. The gate SHALL run on `claude-bridge/claude-sonnet-5-6` at low. The reviewer SHALL run on `openai-codex/gpt-6.2-sol` at high. A brief's effort SHALL replace the default effort but never the model.

#### Scenario: The designer and the lead default to Opus at medium

- **WHEN** the designer and the lead are resolved without an explicit effort, and the designer is resolved with effort `high`
- **THEN** both resolve to provider `claude-bridge`, model `claude-opus-5-6` and effort `medium`, and the designer at `high` resolves to `claude-opus-5-6` with effort `high`

#### Scenario: The babysitter runs on Sonnet and the other roles keep their models

- **WHEN** the role table is read and every role in it is resolved without an explicit effort
- **THEN** the table has exactly the entries lead, designer, implementer, reviewer, babysitter and gate; the babysitter and the implementer resolve to provider `claude-bridge` and model `claude-sonnet-5-6`, the babysitter with effort `medium` and the implementer with effort `low`; the gate resolves to `claude-bridge`, `claude-sonnet-5-6` and `low`; and the reviewer resolves to `openai-codex`, `gpt-6.2-sol` and `high`
