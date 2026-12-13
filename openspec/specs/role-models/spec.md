# role-models Specification

## Purpose

Decides which model and effort each agent role runs on, so implementation is always done on the cheaper model and judgment work on the stronger one, and defines how a worker thread is told its role.

## Requirements

### Requirement: Effort defaults and choice

The system SHALL give every role a default effort, with the lead defaulting to high, and SHALL let the agent that starts a worker choose that worker's effort but never its model.

#### Scenario: The lead defaults to high effort

- **WHEN** the lead role is resolved without an explicit effort
- **THEN** its effort is `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the lead defaults to high effort"`

#### Scenario: A chosen effort changes effort only

- **WHEN** an implementer is resolved with effort `xhigh`
- **THEN** its effort is `xhigh` and its model is still `claude-sonnet-5-5`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a brief's effort replaces the table default but never the model"`

### Requirement: Brief header

The system SHALL read a worker thread's role, effort and task name from the first line of its brief, in the form `Role: <role> | Effort: <effort> | Task: <task name>`, and SHALL NOT treat a header found on any later line as a brief.

#### Scenario: A header on the first line is read

- **WHEN** a brief starts with `Role: implementer | Effort: low | Task: bump pi to 1.8`
- **THEN** the role is implementer, the effort is low and the task is "bump pi to 1.8"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a brief header on the first line gives role, effort and task"`

#### Scenario: A header further down is ignored

- **WHEN** a prompt quotes a header on its second line
- **THEN** the prompt is not treated as a brief
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a header that is not on the first line is ignored"`

### Requirement: Bad briefs are reported

The system SHALL report an unknown role, an unknown effort or a malformed header as an error instead of falling back to some model.

#### Scenario: Unknown role

- **WHEN** a brief names the role "wizard"
- **THEN** the result is an error that names "wizard"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "an unknown role is an error, not a silent fallback"`

#### Scenario: Unknown effort

- **WHEN** a brief names the effort "enormous"
- **THEN** the result is an error that names "enormous"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "an unknown effort is an error"`

### Requirement: Decorated headers are read

The system SHALL read a brief header that is wrapped in backticks, bold markers or a quote mark.

#### Scenario: Header in backticks

- **WHEN** the first line of a brief is the header wrapped in backticks, bold markers or after a quote mark
- **THEN** role, effort and task are read as if it were plain
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a header wrapped in backticks or bold is still read"`

### Requirement: A thread's role is assigned once

The system SHALL make a thread that receives no brief the task lead, SHALL assign a briefed thread the role in its brief, and SHALL never change a role once assigned, except as the requirement "A child thread is never a lead" says. The role SHALL be decided by the thread's first message, also when the plugin first handles the thread at a later message (for example because the plugin was not running when the first message arrived). A thread whose first message is a brief SHALL NOT become a lead.

#### Scenario: Unbriefed thread

- **WHEN** a thread's first message has no brief header
- **THEN** the thread is the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a thread started without a brief leads the task"`

#### Scenario: Briefed thread

- **WHEN** a thread's first message starts with a valid header
- **THEN** it gets that role, task and effort
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a valid brief assigns its role, task and effort"`

#### Scenario: Later messages

- **WHEN** a thread that has a role receives a message with another header
- **THEN** its role is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "an assigned role never changes, whatever later messages say"`

#### Scenario: Brief handled late

- **WHEN** a thread in a task worktree has no saved role, its first saved message is `Role: implementer | Effort: medium | Task: Ship it` followed by brief text, and it then receives the plain message "Review fix round 1"
- **THEN** the thread is assigned the implementer role with task "Ship it" and effort medium, the implementer model from the role table is set, the thread is named "Implementer: Ship it", the saved role entry says implementer, and the thread is not the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a thread whose first message was a brief takes that role at a later message"`

#### Scenario: Plain first message handled late

- **WHEN** a thread in a task worktree has no saved role, its first saved message is the plain text "Fix the sidebar", and it then receives a message starting with `Role: reviewer | Effort: medium | Task: Ship it`
- **THEN** the thread is the lead and not a reviewer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a thread whose first message was plain leads even if a later message is a brief"`

### Requirement: A bad brief blocks the thread

The system SHALL keep a thread whose brief could not be read without a role, SHALL NOT make it a lead on a later message, and SHALL assign its role when a corrected brief arrives.

#### Scenario: Plain message after a bad brief

- **WHEN** a thread got a brief naming an unknown role and then receives a plain message
- **THEN** it is still blocked and is not the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a bad brief blocks the thread and a later plain message does not make it a lead"`

#### Scenario: Corrected brief

- **WHEN** a blocked thread receives a valid header
- **THEN** it gets that role
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a corrected brief clears the block"`

#### Scenario: Roles saved by an older version

- **WHEN** a session holds a role saved in the older format
- **THEN** it is read as the same role, and unreadable data counts as no role
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a role saved by an older version of the plugin is still understood"`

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

### Requirement: A raised effort needs a reason

The system SHALL refuse a brief whose effort is above its role's default effort in the role table unless the brief's second line is `Reason: <text>` with non-empty text. A refused brief SHALL block the thread like any bad brief, with an error that names the effort and says to add a `Reason:` line. A brief at or below its role's default, or with no effort, SHALL need no reason.

#### Scenario: Raised effort without a reason is refused

- **WHEN** a thread receives `Role: implementer | Effort: high | Task: x` with no `Reason:` line after it
- **THEN** the thread is blocked with an error that names "high" and "Reason:"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a brief that raises effort without a reason is refused and blocks the thread"`

#### Scenario: Raised effort with a reason is accepted

- **WHEN** a thread receives `Role: implementer | Effort: high | Task: x` followed by the line `Reason: the first worker stopped before running the checks`
- **THEN** the thread is an implementer with effort `high` for task "x"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a brief that raises effort with a Reason line is accepted"`

#### Scenario: Default or lower effort needs no reason

- **WHEN** threads receive briefs with no `Reason:` line for an implementer at `medium`, an implementer at `low`, an implementer with no effort, and a reviewer at `high`
- **THEN** each thread gets its role, with effort `medium`, `low`, none and `high` respectively
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "an effort at or below the role's default needs no reason"`

#### Scenario: The threshold is each role's own default

- **WHEN** threads receive briefs with no `Reason:` line for a reviewer at `xhigh` and a babysitter at `high`
- **THEN** both threads are blocked with an error that names the effort
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "the reason is required above each role's own default"`

#### Scenario: An empty or misplaced reason does not count

- **WHEN** a brief for an implementer at `high` has an empty `Reason:` line after the header, or has its `Reason:` line only after a blank line or further down
- **THEN** the thread is blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "an empty or misplaced Reason line does not count"`

#### Scenario: A decorated reason line is read

- **WHEN** the `Reason:` line after the header of an implementer brief at `high` is wrapped in backticks, bold markers or after a quote mark
- **THEN** the thread is an implementer with effort `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a Reason line in backticks or bold is still read"`

### Requirement: Model and provider by role

The system SHALL know exactly these roles: lead, designer, implementer, reviewer and PR babysitter. It SHALL run the implementer role on `claude-bridge/claude-sonnet-5-5`, the reviewer role on `openai-codex/gpt-6.2-sol` at high effort, and every other role (lead, designer, PR babysitter, gate check) on `claude-bridge/claude-opus-5-5`. Every role except the reviewer SHALL run through the `claude-bridge` provider, so their usage counts against the Claude plan; the reviewer's usage counts against the ChatGPT plan.

#### Scenario: Implementation runs on Sonnet, review on GPT-6.2 Sol and everything else on Opus

- **WHEN** the model for each role, including the designer, is looked up in the role table
- **THEN** the implementer resolves to `claude-sonnet-5-5`, the reviewer resolves to provider `openai-codex`, model `gpt-6.2-sol` and effort `high`, and every other role resolves to `claude-opus-5-5`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the implementer runs on Sonnet, the reviewer on GPT-6.2 Sol and every other role on Opus"`

#### Scenario: Every role but the reviewer uses the bridge

- **WHEN** the provider for each role, including the designer, is looked up in the role table
- **THEN** it is `claude-bridge` for every role except the reviewer, and `openai-codex` for the reviewer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "every role but the reviewer runs through the Claude Code bridge"`

#### Scenario: There is no verifier role

- **WHEN** the role list and the role table are read
- **THEN** the roles are exactly lead, designer, implementer, reviewer and babysitter, and the role table has entries for those roles and the gate check only
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the roles are lead, designer, implementer, reviewer and babysitter, with no verifier"`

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

### Requirement: A child thread is a worker or a helper, never the lead

A thread that pi-gui started for a parent thread (its `pi-gui-parent-session` flag is set) SHALL NOT be a lead. When it next receives a message, its role SHALL come from the brief in its first saved message, also when its saved role is lead. With no brief there, it SHALL become a helper: its saved role entry SHALL be `{ "kind": "helper" }`, and the plugin SHALL NOT change its model, thinking level or session name. A thread without the flag SHALL be assigned as before.

#### Scenario: A child without a brief is a helper

- **WHEN** a thread in a task worktree with `pi-gui-parent-session` set and no saved role receives the plain first message "Look into the flaky test"
- **THEN** its last saved role entry is `{ "kind": "helper" }`, no saved role entry names the lead, and the plugin set no model, no thinking level and no session name
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a child thread without a brief becomes a helper and never leads"`

#### Scenario: A child saved as lead takes the role from its first brief

- **WHEN** a session in a task worktree with `pi-gui-parent-session` set holds the saved role lead, its first saved message is `Role: implementer | Effort: medium | Task: Merge card` followed by brief text, and it receives the plain message "Your turn ended before you finished"
- **THEN** the thread is assigned the implementer role with task "Merge card" and effort medium, the implementer model from the role table is set, the thread is named "Implementer: Merge card", and the saved role entry says implementer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a child thread saved as lead takes the role from its first brief"`

#### Scenario: A child saved as lead without a brief becomes a helper

- **WHEN** a session in a task worktree with `pi-gui-parent-session` set holds the saved role lead and the plain first message "Fix the sidebar", and receives the message "Fix the sidebar"
- **THEN** its last saved role entry is `{ "kind": "helper" }`, and the plugin set no model
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a child thread saved as lead without a brief becomes a helper"`

#### Scenario: A thread without a parent leads as before

- **WHEN** a thread in a task worktree without `pi-gui-parent-session` receives the plain first message "Fix the sidebar", and another session without the flag, saved as lead, receives a plain message
- **THEN** both are the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a thread without a parent leads as before"`

### Requirement: A helper stays a helper and cannot change the task

A helper SHALL stay a helper for the life of the thread, also after a restart and whatever later messages say. A helper SHALL be refused `set_stage`, `amend_contract` and `switch_task_kind`, and the task state SHALL NOT change.

#### Scenario: A helper stays a helper

- **WHEN** a session in a task worktree with `pi-gui-parent-session` set holds the saved role entry `{ "kind": "helper" }` (a restarted app), receives the plain message "More please", and then receives a message starting with `Role: implementer | Effort: medium | Task: Ship it`
- **THEN** the plugin saved no new role entry, and set no model, no thinking level and no session name
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a helper keeps its helper assignment after a restart and later messages"`

#### Scenario: A helper cannot change the task

- **WHEN** a helper thread in a task worktree at stage build calls `set_stage` with stage pr, `amend_contract` with a reason, and `switch_task_kind` with kind plan
- **THEN** each result contains "Only the task lead", and the task state file is byte for byte the same as before the calls
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-helpers.test.ts "a helper thread cannot change the stage, amend the contract or switch the task kind"`
