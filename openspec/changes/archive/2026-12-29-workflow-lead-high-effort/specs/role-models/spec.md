## MODIFIED Requirements

### Requirement: A lead's model and effort are set once, only in the lifecycle

The system SHALL set a lead's model and effort only when the role is assigned, never at a later message or after a restart. The one exception is the raise to `high` when the lead's epic plan is approved. A thread that is not in a task worktree with OpenSpec SHALL keep its model and effort.

#### Scenario: A thread outside the lifecycle keeps its model and effort

- **WHEN** a thread in the primary checkout of a repository with OpenSpec, and a thread in a task worktree of a repository without OpenSpec, each receive the plain first message "Fix the sidebar"
- **THEN** neither thread has a model or an effort set by the plugin
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a thread outside a task worktree keeps its model and effort"`

#### Scenario: Later changes in the lead thread are left alone

- **WHEN** a lead got the table model and effort at its first message, the user then changes the effort to `low`, and the thread receives the message "Continue"; and a restarted session saved as lead receives the message "Continue"
- **THEN** the plugin sets no model and no effort at either "Continue" message, and the first thread is still at effort `low`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "the lead's model and effort are set once and later changes are left alone"`

## ADDED Requirements

### Requirement: A lead whose epic plan is approved runs at high effort

When a lifecycle task lead gets a `propose_epic_plan` result with `details.workflowApproved` equal to `true`, the lifecycle plugin SHALL set the thread's effort to `high`, unless `pi-gui-effort-picked` holds a known effort. It SHALL do this only at that result. It SHALL set no effort for any other result, for a thread that is not the lead, or for a thread outside the lifecycle.

#### Scenario: An approved epic plan raises the lead to high

- **WHEN** a lead in a task worktree with no picked flags got effort `medium` at its first message "Fix the sidebar", and then gets a `propose_epic_plan` tool result with `details` `{ workflowApproved: true }`
- **THEN** the plugin sets effort `high` once and the thread ends at effort `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose epic plan is approved runs its next request at high effort"`

#### Scenario: A picked effort is kept at approval

- **WHEN** a lead in a task worktree with `pi-gui-effort-picked` set to `low` got effort `low` at its first message, and then gets a `propose_epic_plan` tool result with `details` `{ workflowApproved: true }`
- **THEN** the plugin sets no effort at the result and the thread is still at effort `low`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead with a picked effort keeps it when its epic plan is approved"`

#### Scenario: An effort set after approval is left alone

- **WHEN** a lead was raised to `high` by an approved epic plan, the user then changes the effort to `low`, and the thread receives the message "Continue"
- **THEN** the plugin sets no effort at "Continue" and the thread is still at effort `low`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "an effort the user sets after the epic plan is approved is left alone"`

#### Scenario: Other results and other threads change no effort

- **WHEN** a lead in a task worktree gets a `propose_epic_plan` result with `details` `{}` (a declined or refused plan); a thread in the primary checkout whose saved role is lead gets a result with `{ workflowApproved: true }`; and a thread whose saved role is designer gets a result with `{ workflowApproved: true }`
- **THEN** the plugin sets no effort at any of these results
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "results without an approval and threads that are not the lead change no effort"`
