## ADDED Requirements

### Requirement: The reviewer falls back to Opus 5.6 when its model cannot be used

The system SHALL give the reviewer role the fallback model `claude-bridge/claude-opus-5-6` and no other role a fallback. When a thread takes the reviewer role and its model is unknown or cannot be set (for example because the provider has no sign-in), the system SHALL set the fallback model instead, keep the effort, assign the role, and show a message in that thread that names the reviewer model and the fallback model. The fallback is decided only when the role is assigned.

#### Scenario: Only the reviewer has a fallback

- **WHEN** the role table is read
- **THEN** the reviewer's fallback is `claude-bridge/claude-opus-5-6` and no other role has a fallback
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "only the reviewer has a fallback model, and it is Opus on the bridge"`

#### Scenario: Reviewer model has no sign-in or is unknown

- **WHEN** a thread in a task worktree receives the brief `Role: reviewer | Effort: high | Task: Ship it`, once when setting `openai-codex/gpt-6.2-sol` is refused and once when the model registry does not know `openai-codex/gpt-6.2-sol`
- **THEN** in both cases the model set last is `claude-bridge/claude-opus-5-6`, the effort is high, the thread is named "Reviewer: Ship it", its saved role is reviewer, and the thread shows one displayed message that names both `openai-codex/gpt-6.2-sol` and `claude-bridge/claude-opus-5-6`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer whose OpenAI model cannot be set runs on Opus and says so" && node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer whose OpenAI model is unknown runs on Opus and says so"`

#### Scenario: Reviewer model is available

- **WHEN** a thread receives a reviewer brief and `openai-codex/gpt-6.2-sol` can be set
- **THEN** the only model set is `openai-codex/gpt-6.2-sol` and the thread shows no fallback message
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer with its OpenAI model available runs on it without a fallback message"`

#### Scenario: Neither model can be used

- **WHEN** a thread receives a reviewer brief and neither `openai-codex/gpt-6.2-sol` nor `claude-bridge/claude-opus-5-6` can be set
- **THEN** the thread is blocked without a role, and the saved error names both models
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer is blocked when neither its model nor its fallback can be set"`

#### Scenario: Other roles do not fall back

- **WHEN** a thread receives an implementer brief and its model cannot be set
- **THEN** the thread is blocked as before and no other model is tried
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "an implementer whose model cannot be set is blocked and tries no fallback"`

## MODIFIED Requirements

### Requirement: Role models and default efforts

The role table SHALL hold exactly the lead, designer, implementer, reviewer, babysitter and gate. Lead, designer and gate SHALL run on `claude-bridge/claude-opus-5-6` at medium. Implementer and babysitter SHALL run on `claude-bridge/claude-sonnet-5-6` at medium. The reviewer SHALL run on `openai-codex/gpt-6.2-sol` at high. A brief's effort SHALL replace the default effort but never the model.

#### Scenario: The designer and the lead default to Opus at medium

- **WHEN** the designer and the lead are resolved without an explicit effort, and the designer is resolved with effort `high`
- **THEN** both resolve to provider `claude-bridge`, model `claude-opus-5-6` and effort `medium`, and the designer at `high` resolves to `claude-opus-5-6` with effort `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the designer and the lead run on Opus at medium by default"`

#### Scenario: The babysitter runs on Sonnet and the other roles keep their models

- **WHEN** the role table is read and every role in it is resolved without an explicit effort
- **THEN** the table has exactly the entries lead, designer, implementer, reviewer, babysitter and gate; the babysitter and the implementer resolve to provider `claude-bridge`, model `claude-sonnet-5-6` and effort `medium`; the gate resolves to `claude-bridge`, `claude-opus-5-6` and `medium`; and the reviewer resolves to `openai-codex`, `gpt-6.2-sol` and `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the babysitter runs on Sonnet at medium and the other roles keep their models"`

### Requirement: A designer brief starts a designer at medium by default

The system SHALL give a thread whose brief starts with `Role: designer | Effort: <effort> | Task: <task>` the designer role, name it `Designer: <task>`, give it the designer instructions, and run it on `claude-bridge/claude-opus-5-6` at medium effort unless the brief chooses another. A designer brief above medium SHALL need a `Reason:` line right after the header, as for any raised effort.

#### Scenario: A designer at high needs a reason

- **WHEN** threads receive `Role: designer | Effort: high | Task: x` with no `Reason:` line, the same header followed by the line `Reason: the design touches every role and the gate`, and `Role: designer | Effort: medium | Task: x` with no `Reason:` line
- **THEN** the first thread is blocked with an error that names "high" and "Reason:", the second is a designer with effort `high` for task "x", and the third is a designer with effort `medium` for task "x"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a designer brief at high needs a Reason line and a designer at medium does not"`

### Requirement: A lead runs on the role table's lead model and effort

When a thread becomes the task lead, the system SHALL set the role table's lead model unless the flag `pi-gui-model-picked` is on. It SHALL set the known effort the flag `pi-gui-effort-picked` holds, else the table's lead effort, also when pi lowered or reset the effort before. Default settings SHALL NOT count as a pick. The lifecycle plugin SHALL register `pi-gui-model-picked` as a boolean flag and `pi-gui-effort-picked` as a string flag.

#### Scenario: A lead with untouched pickers gets the table model and effort

- **WHEN** a thread in a task worktree, with no picked flags, a current effort of `high` (the default effort setting), and a `pi` whose `setModel` resets the effort to `high`, receives the plain first message "Fix the sidebar"
- **THEN** the only model set is `claude-bridge/claude-opus-5-6`, the thread ends at effort `medium`, its saved role is lead, and the plugin registered `pi-gui-model-picked` with type `boolean` and `pi-gui-effort-picked` with type `string`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead started with untouched pickers runs on the table's lead model and effort"`

#### Scenario: A picked model is kept

- **WHEN** a thread in a task worktree with `pi-gui-model-picked` on and a current effort of `high` receives the plain first message "Fix the sidebar"
- **THEN** no model is set and the thread ends at effort `medium`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose model was picked in the composer keeps it and takes the table effort"`

#### Scenario: A picked effort is kept

- **WHEN** a thread in a task worktree with `pi-gui-effort-picked` set to `low`, a current effort of `off` (pi lowered the pick at creation because the starting model has no reasoning), and a `pi` whose `setModel` resets the effort to `high`, receives the plain first message "Fix the sidebar"
- **THEN** the only model set is `claude-bridge/claude-opus-5-6` and the thread ends at effort `low`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose effort was picked in the composer keeps it and takes the table model"`

#### Scenario: Workflow and start_thread leads get the table model and effort

- **WHEN** one thread in a task worktree with `pi-gui-workflow-lead` set, and another with `pi-gui-started-by` set, each with a current effort of `high`, start a run on a `pi-gui.thread-message` custom message with plain text
- **THEN** each thread is the lead, the only model set is `claude-bridge/claude-opus-5-6`, and each ends at effort `medium`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a workflow subtask lead and a start_thread lead run on the table's lead model and effort"`

### Requirement: A missing lead model does not block the lead

When the table's lead model is unknown or cannot be set, the thread SHALL keep its model, SHALL still become the lead, SHALL still get the table effort unless its effort was picked, and SHALL show one displayed message that names the table's lead model.

#### Scenario: The table's lead model is not available

- **WHEN** a thread in a task worktree with no picked flags and a current effort of `high` receives the plain first message "Fix the sidebar", once with a model registry that does not know `claude-bridge/claude-opus-5-6` and once with a `pi` that refuses to set it
- **THEN** in both cases the thread keeps its model, its saved role is lead and not blocked, it ends at effort `medium`, and it shows one displayed message that names `claude-bridge/claude-opus-5-6`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose table model is not available keeps its model, leads, and says so"`

## REMOVED Requirements

### Requirement: The reviewer falls back to Opus when its model cannot be used

**Reason**: Replaced by "The reviewer falls back to Opus 5.6 when its model cannot be used". It has the 5.6 fallback, and one scenario for an unknown or refused reviewer model instead of two with the same behaviour.

**Migration**: None. The fallback still happens in the same cases.
