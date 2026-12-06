## ADDED Requirements

### Requirement: Model and provider by role

The system SHALL know exactly these roles: lead, implementer, reviewer and PR babysitter. It SHALL run the implementer role on `claude-bridge/claude-sonnet-5-5`, the reviewer role on `openai-codex/gpt-6.2-sol` at high effort, and every other role (lead, PR babysitter, gate check) on `claude-bridge/claude-opus-5-5`. Every role except the reviewer SHALL run through the `claude-bridge` provider, so their usage counts against the Claude plan; the reviewer's usage counts against the ChatGPT plan.

#### Scenario: Implementation runs on Sonnet, review on GPT-6.2 Sol and everything else on Opus

- **WHEN** the model for each role is looked up in the role table
- **THEN** the implementer resolves to `claude-sonnet-5-5`, the reviewer resolves to provider `openai-codex`, model `gpt-6.2-sol` and effort `high`, and every other role resolves to `claude-opus-5-5`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the implementer runs on Sonnet, the reviewer on GPT-6.2 Sol and every other role on Opus"`

#### Scenario: Every role but the reviewer uses the bridge

- **WHEN** the provider for each role is looked up in the role table
- **THEN** it is `claude-bridge` for every role except the reviewer, and `openai-codex` for the reviewer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "every role but the reviewer runs through the Claude Code bridge"`

#### Scenario: There is no verifier role

- **WHEN** the role list and the role table are read
- **THEN** the roles are exactly lead, implementer, reviewer and babysitter, and the role table has entries for those roles and the gate check only
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the roles are lead, implementer, reviewer and babysitter, with no verifier"`

### Requirement: The reviewer falls back to Opus when its model cannot be used

The system SHALL give the reviewer role the fallback model `claude-bridge/claude-opus-5-5` and no other role a fallback. When a thread takes the reviewer role and its model is unknown or cannot be set (for example because the provider has no sign-in), the system SHALL set the fallback model instead, keep the effort, assign the role, and show a message in that thread that names the reviewer model and the fallback model. The fallback is decided only when the role is assigned.

#### Scenario: Only the reviewer has a fallback

- **WHEN** the role table is read
- **THEN** the reviewer's fallback is `claude-bridge/claude-opus-5-5` and no other role has a fallback
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "only the reviewer has a fallback model, and it is Opus on the bridge"`

#### Scenario: Reviewer model has no sign-in

- **WHEN** a thread in a task worktree receives the brief `Role: reviewer | Effort: high | Task: Ship it` and setting `openai-codex/gpt-6.2-sol` is refused
- **THEN** the model set last is `claude-bridge/claude-opus-5-5`, the effort is high, the thread is named "Reviewer: Ship it", its saved role is reviewer, and the thread shows one displayed message that names both `openai-codex/gpt-6.2-sol` and `claude-bridge/claude-opus-5-5`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer whose OpenAI model cannot be set runs on Opus and says so"`

#### Scenario: Reviewer model is unknown

- **WHEN** a thread receives a reviewer brief and the model registry does not know `openai-codex/gpt-6.2-sol`
- **THEN** the thread runs on `claude-bridge/claude-opus-5-5` with the reviewer role and shows the fallback message
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer whose OpenAI model is unknown runs on Opus and says so"`

#### Scenario: Reviewer model is available

- **WHEN** a thread receives a reviewer brief and `openai-codex/gpt-6.2-sol` can be set
- **THEN** the only model set is `openai-codex/gpt-6.2-sol` and the thread shows no fallback message
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer with its OpenAI model available runs on it without a fallback message"`

#### Scenario: Neither model can be used

- **WHEN** a thread receives a reviewer brief and neither `openai-codex/gpt-6.2-sol` nor `claude-bridge/claude-opus-5-5` can be set
- **THEN** the thread is blocked without a role, and the saved error names both models
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer is blocked when neither its model nor its fallback can be set"`

#### Scenario: Other roles do not fall back

- **WHEN** a thread receives an implementer brief and its model cannot be set
- **THEN** the thread is blocked as before and no other model is tried
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "an implementer whose model cannot be set is blocked and tries no fallback"`

## REMOVED Requirements

### Requirement: Model by role

**Reason**: The reviewer no longer runs on Opus through the bridge. The requirement is replaced by "Model and provider by role", which keeps the same role list and the verifier check.
**Migration**: None. The role table changes in the same commit.
