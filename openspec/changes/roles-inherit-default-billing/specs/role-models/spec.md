## MODIFIED Requirements

### Requirement: Role models and default efforts

The role table SHALL hold exactly the lead, designer, implementer, reviewer, babysitter and gate, and SHALL name no billing type. Lead and designer SHALL run on `anthropic/claude-opus-5-6` at medium. The implementer and the gate SHALL run on `anthropic/claude-sonnet-5-6` at low, and the babysitter on it at medium. The reviewer SHALL run on `openai-codex/gpt-6.2-sol` at high. A brief's effort SHALL replace the default effort but never the model.

#### Scenario: The designer and the lead default to Opus at medium

- **WHEN** the designer and the lead are resolved without an explicit effort, and the designer is resolved with effort `high`
- **THEN** both resolve to provider `anthropic`, model `claude-opus-5-6` and effort `medium`, and the designer at `high` resolves to `claude-opus-5-6` with effort `high`

#### Scenario: The babysitter runs on Sonnet and the other roles keep their models

- **WHEN** the role table is read and every role in it is resolved without an explicit effort
- **THEN** the table has exactly the entries lead, designer, implementer, reviewer, babysitter and gate; the babysitter and the implementer resolve to provider `anthropic` and model `claude-sonnet-5-6`, the babysitter with effort `medium` and the implementer with effort `low`; the gate resolves to `anthropic`, `claude-sonnet-5-6` and `low`; the reviewer resolves to `openai-codex`, `gpt-6.2-sol` and `high`; and no entry names a billing type

### Requirement: A designer brief starts a designer at medium by default

The system SHALL give a thread whose brief starts with `Role: designer | Effort: <effort> | Task: <task>` the designer role, name it `Designer: <task>`, give it the designer instructions, and run it on `anthropic/claude-opus-5-6` at medium effort unless the brief chooses another. A designer brief above medium SHALL need a `Reason:` line right after the header, as for any raised effort.

#### Scenario: A designer at high needs a reason

- **WHEN** threads receive `Role: designer | Effort: high | Task: x` with no `Reason:` line, the same header followed by the line `Reason: the design touches every role and the gate`, and `Role: designer | Effort: medium | Task: x` with no `Reason:` line
- **THEN** the first thread is blocked with an error that names "high" and "Reason:", the second is a designer with effort `high` for task "x", and the third is a designer with effort `medium` for task "x"

### Requirement: A lead runs on the role table's lead model and effort

When a thread becomes the task lead, the system SHALL set the role table's lead model unless the user's pick holds the model at that moment. It SHALL set the known effort the user picked, else the table's lead effort, also when pi lowered or reset the effort before. The lifecycle plugin SHALL ask pi-gui for the thread's picks each time it needs them, in the answer to `pi-gui:decision-policy`. Default settings SHALL NOT count as a pick.

#### Scenario: A lead with untouched pickers gets the table model and effort

- **WHEN** a thread in a task worktree, with both pickers on Default, a current effort of `high` (the default effort setting), and a `pi` whose `setModel` resets the effort to `high`, receives the plain first message "Fix the sidebar"
- **THEN** the only model set is `anthropic/claude-opus-5-6`, the thread ends at effort `medium` and its saved role is lead

#### Scenario: A picked model is kept

- **WHEN** a thread in a task worktree whose picks have the model, with a current effort of `high` receives the plain first message "Fix the sidebar"
- **THEN** no model is set and the thread ends at effort `medium`

#### Scenario: A picked effort is kept

- **WHEN** a thread in a task worktree whose picks have the effort `low`, with a current effort of `off` (pi lowered the pick at creation because the starting model has no reasoning), and a `pi` whose `setModel` resets the effort to `high`, receives the plain first message "Fix the sidebar"
- **THEN** the only model set is `anthropic/claude-opus-5-6` and the thread ends at effort `low`

#### Scenario: Workflow and start_thread leads get the table model and effort

- **WHEN** one thread in a task worktree with `pi-gui-workflow-lead` set, and another with `pi-gui-started-by` set, each with a current effort of `high`, start a run on a `pi-gui.thread-message` custom message with plain text
- **THEN** each thread is the lead, the only model set is `anthropic/claude-opus-5-6`, and each ends at effort `medium`

### Requirement: A missing lead model does not block the lead

When the table's lead model is unknown or cannot be set, the thread SHALL keep its model, SHALL still become the lead, SHALL still get the table effort unless its effort was picked, and SHALL show one displayed message that names the table's lead model.

#### Scenario: The table's lead model is not available

- **WHEN** a thread in a task worktree with no picked flags and a current effort of `high` receives the plain first message "Fix the sidebar", once with a model registry that does not know `anthropic/claude-opus-5-6` and once with a `pi` that refuses to set it
- **THEN** in both cases the thread keeps its model, its saved role is lead and not blocked, it ends at effort `medium`, and it shows one displayed message that names `anthropic/claude-opus-5-6`

### Requirement: The reviewer falls back to Opus 5.6 when its model cannot be used

The system SHALL give the reviewer role the fallback model `anthropic/claude-opus-5-6` and no other role a fallback. When a thread takes the reviewer role and its model is unknown or cannot be set (for example because the provider has no sign-in), the system SHALL set the fallback model instead, keep the effort, assign the role, and show a message in that thread that names the reviewer model and the fallback model. The fallback is decided only when the role is assigned.

#### Scenario: Only the reviewer has a fallback

- **WHEN** the role table is read
- **THEN** the reviewer's fallback is `anthropic/claude-opus-5-6` and no other role has a fallback

#### Scenario: Reviewer model has no sign-in or is unknown

- **WHEN** a thread in a task worktree receives the brief `Role: reviewer | Effort: high | Task: Ship it`, once when setting `openai-codex/gpt-6.2-sol` is refused and once when the model registry does not know `openai-codex/gpt-6.2-sol`
- **THEN** in both cases the model set last is `anthropic/claude-opus-5-6`, the effort is high, the thread is named "Reviewer: Ship it", its saved role is reviewer, and the thread shows one displayed message that names both `openai-codex/gpt-6.2-sol` and `anthropic/claude-opus-5-6`

#### Scenario: Reviewer model is available

- **WHEN** a thread receives a reviewer brief and `openai-codex/gpt-6.2-sol` can be set
- **THEN** the only model set is `openai-codex/gpt-6.2-sol` and the thread shows no fallback message

#### Scenario: Neither model can be used

- **WHEN** a thread receives a reviewer brief and neither `openai-codex/gpt-6.2-sol` nor `anthropic/claude-opus-5-6` can be set
- **THEN** the thread is blocked without a role, and the saved error names both models

#### Scenario: Other roles do not fall back

- **WHEN** a thread receives an implementer brief and its model cannot be set
- **THEN** the thread is blocked as before and no other model is tried

## ADDED Requirements

### Requirement: A role says which sign-in is missing

When a role's model has no credential for the thread's billing type, the lifecycle plugin SHALL NOT set that model and SHALL NOT use another billing type. The displayed message, or the error of a blocked worker, SHALL name the model, the thread's billing type and what is missing, and SHALL point to Settings > Providers when a sign-in or key can fix it.

#### Scenario: Each role names what is missing for its billing type

- **WHEN** in threads whose stored billing type is given, and whose `pi` refuses each model named as missing: a lead on `api` cannot set `anthropic/claude-opus-5-6`; an implementer on `plan` cannot set `anthropic/claude-sonnet-5-6`; and a reviewer on `api` cannot set `openai-codex/gpt-6.2-sol` but can set `anthropic/claude-opus-5-6`
- **THEN** the lead keeps its model, and its message names `anthropic/claude-opus-5-6` and contains `This thread bills to an API key, but no Anthropic API key is set. Add one under Settings > Providers.`
- **AND** the implementer is blocked, and its error names `anthropic/claude-sonnet-5-6` and contains `This thread bills to your Claude Pro/Max plan, but you are not signed in to it. Sign in under Settings > Providers.`
- **AND** the reviewer runs on `anthropic/claude-opus-5-6`, and its message names both models and contains `This thread bills to an API key, and openai-codex models cannot bill to an API key.`
