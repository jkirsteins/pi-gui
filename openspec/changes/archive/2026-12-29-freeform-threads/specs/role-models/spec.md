## MODIFIED Requirements

### Requirement: A helper stays a helper and cannot change the task

A helper SHALL stay a helper for the life of the thread, also after a restart and whatever later messages say. A helper SHALL be refused `set_stage` and `amend_contract`, and the task state SHALL NOT change.

#### Scenario: A helper stays a helper

- **WHEN** a session in a task worktree with `pi-gui-parent-session` set holds the saved role entry `{ "kind": "helper" }` (a restarted app), receives the plain message "More please", and then receives a message starting with `Role: implementer | Effort: medium | Task: Ship it`
- **THEN** the plugin saved no new role entry, and set no model, no thinking level and no session name
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a helper keeps its helper assignment after a restart and later messages"`

#### Scenario: A helper cannot change the task

- **WHEN** a helper thread in a task worktree at stage build calls `set_stage` with stage pr and `amend_contract` with a reason
- **THEN** each result contains "Only the task lead", and the task state file is byte for byte the same as before the calls
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-helpers.test.ts "a helper thread cannot change the stage or amend the contract"`

