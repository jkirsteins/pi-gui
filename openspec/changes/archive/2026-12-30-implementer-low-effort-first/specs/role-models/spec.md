## ADDED Requirements

### Requirement: A failed scenario check raises the implementer to high

When a scenario check fails or times out in a `set_stage` call to `pr` or `monitor`, the lifecycle plugin SHALL run the task's recorded implementer at effort `high` from that thread's next run until the task ends, also after an app restart. The implementer's thread SHALL show one note with the old effort, the new effort and the reason.

#### Scenario: A failed check at either gate raises the implementer at its next run

- **WHEN** a task has a recorded implementer at effort `low`, a scenario's check exits 1, and the lead calls `set_stage` from build to `pr`, or in another task from review to `monitor`; then the implementer has two runs, and its thread starts again at `low` in a restarted plugin and has one more run
- **THEN** in both tasks the gate is refused, the implementer is at `high` in its first run and stays there, its thread has one effort note after two runs, which names `low`, `high` and the failed scenario check, and it is at `high` again after the restart

### Requirement: The raise leaves other cases alone

No other gate failure SHALL raise the implementer's effort: a stopped check, a scenario without a check, and a failure in `check_gate` do not count. The plugin SHALL NOT change an effort the user picked in that thread, or an effort of `high` or above, and SHALL then show no note.

#### Scenario: A timeout counts as a failed check and a missing check does not

- **WHEN** the gate's scenario checks run for a scenario whose check is stopped by its time limit, and for a scenario that has no check
- **THEN** both are gate failures, and only the first is reported as a failed check, which is the signal that raises the implementer

#### Scenario: Other failures do not raise the implementer

- **WHEN** in three tasks with a recorded implementer at `low`, the lead's `set_stage` to `pr` is refused only because the work is not committed and pushed, the lead's `set_stage` to `pr` is stopped while a check runs, and `check_gate` for `pr` reports a failed check; then each implementer runs
- **THEN** the plugin sets no effort in any of the three threads and shows no effort note

#### Scenario: A picked effort and an effort of high or above stay

- **WHEN** a scenario check failed at the gate into `pr`, and the implementer's next run starts at `low` with `low` picked by the user, at `high` with no pick, at `xhigh` with no pick, or at `low` with no pick
- **THEN** the plugin sets no effort and shows no note in the first three cases, and sets `high` in the last

## MODIFIED Requirements

### Requirement: Role models and default efforts

The role table SHALL hold exactly the lead, designer, implementer, reviewer, babysitter and gate. Lead, designer and gate SHALL run on `claude-bridge/claude-opus-5-6` at medium. The implementer SHALL run on `claude-bridge/claude-sonnet-5-6` at low, and the babysitter on the same model at medium. The reviewer SHALL run on `openai-codex/gpt-6.2-sol` at high. A brief's effort SHALL replace the default effort but never the model.

#### Scenario: The designer and the lead default to Opus at medium

- **WHEN** the designer and the lead are resolved without an explicit effort, and the designer is resolved with effort `high`
- **THEN** both resolve to provider `claude-bridge`, model `claude-opus-5-6` and effort `medium`, and the designer at `high` resolves to `claude-opus-5-6` with effort `high`

#### Scenario: The babysitter runs on Sonnet and the other roles keep their models

- **WHEN** the role table is read and every role in it is resolved without an explicit effort
- **THEN** the table has exactly the entries lead, designer, implementer, reviewer, babysitter and gate; the babysitter and the implementer resolve to provider `claude-bridge` and model `claude-sonnet-5-6`, the babysitter with effort `medium` and the implementer with effort `low`; the gate resolves to `claude-bridge`, `claude-opus-5-6` and `medium`; and the reviewer resolves to `openai-codex`, `gpt-6.2-sol` and `high`

### Requirement: A raised effort needs a reason

The system SHALL refuse a brief whose effort is above its role's default effort in the role table unless the brief's second line is `Reason: <text>` with non-empty text. A refused brief SHALL block the thread like any bad brief, with an error that names the effort and says to add a `Reason:` line. A brief at or below its role's default, or with no effort, SHALL need no reason.

#### Scenario: Raised effort without a reason is refused

- **WHEN** a thread receives `Role: implementer | Effort: high | Task: x`, or the same header with effort `medium`, with no `Reason:` line after it
- **THEN** the thread is blocked with an error that names the effort and "Reason:"

#### Scenario: Raised effort with a reason is accepted

- **WHEN** a thread receives `Role: implementer | Effort: high | Task: x` followed by the line `Reason: the first worker stopped before running the checks`
- **THEN** the thread is an implementer with effort `high` for task "x"

#### Scenario: Default or lower effort needs no reason

- **WHEN** threads receive briefs with no `Reason:` line for a babysitter at `medium`, an implementer at `low`, an implementer with no effort, and a reviewer at `high`
- **THEN** each thread gets its role, with effort `medium`, `low`, none and `high` respectively

#### Scenario: The threshold is each role's own default

- **WHEN** threads receive briefs with no `Reason:` line for a reviewer at `xhigh` and a babysitter at `high`
- **THEN** both threads are blocked with an error that names the effort

#### Scenario: An empty or misplaced reason does not count

- **WHEN** a brief for an implementer at `high` has an empty `Reason:` line after the header, or has its `Reason:` line only after a blank line or further down
- **THEN** the thread is blocked

#### Scenario: A decorated reason line is read

- **WHEN** the `Reason:` line after the header of an implementer brief at `high` is wrapped in backticks, bold markers or after a quote mark
- **THEN** the thread is an implementer with effort `high`

### Requirement: A thread's role is assigned once

The system SHALL make a thread that receives no brief the task lead, SHALL assign a briefed thread the role in its brief, and SHALL never change a role once assigned, except as the requirement "A child thread is never a lead" says. The role SHALL be decided by the thread's first message, also when the plugin first handles the thread at a later message (for example because the plugin was not running when the first message arrived). A thread whose first message is a brief SHALL NOT become a lead.

#### Scenario: Unbriefed thread

- **WHEN** a thread's first message has no brief header
- **THEN** the thread is the lead

#### Scenario: Briefed thread

- **WHEN** a thread's first message starts with a valid header
- **THEN** it gets that role, task and effort

#### Scenario: Later messages

- **WHEN** a thread that has a role receives a message with another header
- **THEN** its role is unchanged

#### Scenario: Brief handled late

- **WHEN** a thread in a task worktree has no saved role, its first saved message is `Role: implementer | Effort: low | Task: Ship it` followed by brief text, and it then receives the plain message "Review fix round 1"
- **THEN** the thread is assigned the implementer role with task "Ship it" and effort low, the implementer model from the role table is set, the thread is named "Implementer: Ship it", the saved role entry says implementer, and the thread is not the lead

#### Scenario: Plain first message handled late

- **WHEN** a thread in a task worktree has no saved role, its first saved message is the plain text "Fix the sidebar", and it then receives a message starting with `Role: reviewer | Effort: medium | Task: Ship it`
- **THEN** the thread is the lead and not a reviewer

### Requirement: A child thread is a worker or a helper, never the lead

A thread that pi-gui started for a parent thread (its `pi-gui-parent-session` flag is set) SHALL NOT be a lead. When it next receives a message, its role SHALL come from the brief in its first saved message, also when its saved role is lead. With no brief there, it SHALL become a helper: its saved role entry SHALL be `{ "kind": "helper" }`, and the plugin SHALL NOT change its model, thinking level or session name. A thread without the flag SHALL be assigned as before.

#### Scenario: A child without a brief is a helper

- **WHEN** a thread in a task worktree with `pi-gui-parent-session` set and no saved role receives the plain first message "Look into the flaky test"
- **THEN** its last saved role entry is `{ "kind": "helper" }`, no saved role entry names the lead, and the plugin set no model, no thinking level and no session name

#### Scenario: A child saved as lead takes the role from its first brief

- **WHEN** a session in a task worktree with `pi-gui-parent-session` set holds the saved role lead, its first saved message is `Role: implementer | Effort: low | Task: Merge card` followed by brief text, and it receives the plain message "Your turn ended before you finished"
- **THEN** the thread is assigned the implementer role with task "Merge card" and effort low, the implementer model from the role table is set, the thread is named "Implementer: Merge card", and the saved role entry says implementer

#### Scenario: A child saved as lead without a brief becomes a helper

- **WHEN** a session in a task worktree with `pi-gui-parent-session` set holds the saved role lead and the plain first message "Fix the sidebar", and receives the message "Fix the sidebar"
- **THEN** its last saved role entry is `{ "kind": "helper" }`, and the plugin set no model

#### Scenario: A thread without a parent leads as before

- **WHEN** a thread in a task worktree without `pi-gui-parent-session` receives the plain first message "Fix the sidebar", and another session without the flag, saved as lead, receives a plain message
- **THEN** both are the lead
