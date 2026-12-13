## REMOVED Requirements

### Requirement: A child thread is never a lead

**Reason**: A child thread without a brief was blocked and could do no work. It now becomes a read-only helper (TASK-365). A child thread still never becomes the lead.

**Migration**: Replaced by "A child thread is a worker or a helper, never the lead" and "A helper stays a helper and cannot change the task" below. The scenarios for a child saved as lead with a brief, and for a thread without a parent, are kept unchanged there.

## ADDED Requirements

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
