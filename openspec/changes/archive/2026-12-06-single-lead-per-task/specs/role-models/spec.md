## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: A child thread is never a lead

A thread that pi-gui started for a parent thread (its `pi-gui-parent-session` flag is set) SHALL NOT be a lead. When it next receives a message, its role SHALL come from the brief in its first saved message. With no valid brief there, it SHALL be blocked, and the block error SHALL say it was started by another thread without a valid brief. This SHALL also apply when the thread's saved role is lead. A thread without the flag SHALL be assigned as before.

#### Scenario: A child without a brief is blocked

- **WHEN** a thread in a task worktree with `pi-gui-parent-session` set and no saved role receives the plain first message "Look into the flaky test"
- **THEN** the thread is blocked and not the lead, its saved role entry is blocked, and the error says it was started by another thread without a brief
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a child thread without a brief is blocked and never leads"`

#### Scenario: A child saved as lead takes the role from its first brief

- **WHEN** a session in a task worktree with `pi-gui-parent-session` set holds the saved role lead, its first saved message is `Role: implementer | Effort: medium | Task: Merge card` followed by brief text, and it receives the plain message "Your turn ended before you finished"
- **THEN** the thread is assigned the implementer role with task "Merge card" and effort medium, the implementer model from the role table is set, the thread is named "Implementer: Merge card", and the saved role entry says implementer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a child thread saved as lead takes the role from its first brief"`

#### Scenario: A child saved as lead without a brief is blocked

- **WHEN** a session in a task worktree with `pi-gui-parent-session` set holds the saved role lead and a plain first message, receives a message, and then calls `set_stage`
- **THEN** the thread is blocked and not the lead, and the `set_stage` call is refused without changing the stage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a child thread saved as lead without a brief is blocked and cannot change the stage"`

#### Scenario: A thread without a parent leads as before

- **WHEN** a thread in a task worktree without `pi-gui-parent-session` receives the plain first message "Fix the sidebar", and another session without the flag, saved as lead, receives a plain message
- **THEN** both are the lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a thread without a parent leads as before"`
