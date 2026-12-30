## MODIFIED Requirements

### Requirement: A lead runs on the role table's lead model and effort

When a thread becomes the task lead, the system SHALL set the role table's lead model unless the user's pick holds the model at that moment. It SHALL set the known effort the user picked, else the table's lead effort, also when pi lowered or reset the effort before. The lifecycle plugin SHALL ask pi-gui for the thread's picks each time it needs them, in the answer to `pi-gui:decision-policy`. Default settings SHALL NOT count as a pick.

#### Scenario: A lead with untouched pickers gets the table model and effort

- **WHEN** a thread in a task worktree, with both pickers on Default, a current effort of `high` (the default effort setting), and a `pi` whose `setModel` resets the effort to `high`, receives the plain first message "Fix the sidebar"
- **THEN** the only model set is `claude-bridge/claude-opus-5-6`, the thread ends at effort `medium` and its saved role is lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead started with untouched pickers runs on the table's lead model and effort"`

#### Scenario: A picked model is kept

- **WHEN** a thread in a task worktree whose picks have the model, with a current effort of `high` receives the plain first message "Fix the sidebar"
- **THEN** no model is set and the thread ends at effort `medium`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose model was picked in the composer keeps it and takes the table effort"`

#### Scenario: A picked effort is kept

- **WHEN** a thread in a task worktree whose picks have the effort `low`, with a current effort of `off` (pi lowered the pick at creation because the starting model has no reasoning), and a `pi` whose `setModel` resets the effort to `high`, receives the plain first message "Fix the sidebar"
- **THEN** the only model set is `claude-bridge/claude-opus-5-6` and the thread ends at effort `low`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose effort was picked in the composer keeps it and takes the table model"`

#### Scenario: Workflow and start_thread leads get the table model and effort

- **WHEN** one thread in a task worktree with `pi-gui-workflow-lead` set, and another with `pi-gui-started-by` set, each with a current effort of `high`, start a run on a `pi-gui.thread-message` custom message with plain text
- **THEN** each thread is the lead, the only model set is `claude-bridge/claude-opus-5-6`, and each ends at effort `medium`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a workflow subtask lead and a start_thread lead run on the table's lead model and effort"`

### Requirement: A lead whose epic plan is approved runs at high effort

When a lifecycle task lead gets a `propose_epic_plan` result with `details.workflowApproved` equal to `true`, the lifecycle plugin SHALL set the thread's effort to `high`, unless the thread's picks hold a known effort at that moment. It SHALL do this only at that result. It SHALL set no effort for any other result, for a thread that is not the lead, or for a thread outside the lifecycle.

#### Scenario: An approved epic plan raises the lead to high

- **WHEN** a lead in a task worktree with both pickers on Default got effort `medium` at its first message "Fix the sidebar", and then gets a `propose_epic_plan` tool result with `details` `{ workflowApproved: true }`
- **THEN** the plugin sets effort `high` once and the thread ends at effort `high`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose epic plan is approved runs its next request at high effort"`

#### Scenario: A picked effort is kept at approval

- **WHEN** a lead in a task worktree with both pickers on Default got effort `medium` at its first message, the user then picks the effort `low` in the thread, and the lead gets a `propose_epic_plan` tool result with `details` `{ workflowApproved: true }`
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
