## ADDED Requirements

### Requirement: A lead runs on the role table's lead model and effort

When a thread becomes the task lead, the system SHALL set the role table's lead model unless the flag `pi-gui-model-picked` is on. It SHALL set the known effort the flag `pi-gui-effort-picked` holds, else the table's lead effort, also when pi lowered or reset the effort before. Default settings SHALL NOT count as a pick. The lifecycle plugin SHALL register `pi-gui-model-picked` as a boolean flag and `pi-gui-effort-picked` as a string flag.

#### Scenario: A lead with untouched pickers gets the table model and effort

- **WHEN** a thread in a task worktree, with no picked flags, a current effort of `high` (the default effort setting), and a `pi` whose `setModel` resets the effort to `high`, receives the plain first message "Fix the sidebar"
- **THEN** the only model set is `claude-bridge/claude-opus-5-5`, the thread ends at effort `medium`, its saved role is lead, and the plugin registered `pi-gui-model-picked` with type `boolean` and `pi-gui-effort-picked` with type `string`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead started with untouched pickers runs on the table's lead model and effort"`

#### Scenario: A picked model is kept

- **WHEN** a thread in a task worktree with `pi-gui-model-picked` on and a current effort of `high` receives the plain first message "Fix the sidebar"
- **THEN** no model is set and the thread ends at effort `medium`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose model was picked in the composer keeps it and takes the table effort"`

#### Scenario: A picked effort is kept

- **WHEN** a thread in a task worktree with `pi-gui-effort-picked` set to `low`, a current effort of `off` (pi lowered the pick at creation because the starting model has no reasoning), and a `pi` whose `setModel` resets the effort to `high`, receives the plain first message "Fix the sidebar"
- **THEN** the only model set is `claude-bridge/claude-opus-5-5` and the thread ends at effort `low`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose effort was picked in the composer keeps it and takes the table model"`

#### Scenario: Workflow and start_thread leads get the table model and effort

- **WHEN** one thread in a task worktree with `pi-gui-workflow-lead` set, and another with `pi-gui-started-by` set, each with a current effort of `high`, start a run on a `pi-gui.thread-message` custom message with plain text
- **THEN** each thread is the lead, the only model set is `claude-bridge/claude-opus-5-5`, and each ends at effort `medium`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a workflow subtask lead and a start_thread lead run on the table's lead model and effort"`

### Requirement: A lead's model and effort are set once, only in the lifecycle

The system SHALL set a lead's model and effort only when the role is assigned, never at a later message or after a restart. A thread that is not in a task worktree with OpenSpec SHALL keep its model and effort.

#### Scenario: A thread outside the lifecycle keeps its model and effort

- **WHEN** a thread in the primary checkout of a repository with OpenSpec, and a thread in a task worktree of a repository without OpenSpec, each receive the plain first message "Fix the sidebar"
- **THEN** neither thread has a model or an effort set by the plugin
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a thread outside a task worktree keeps its model and effort"`

#### Scenario: Later changes in the lead thread are left alone

- **WHEN** a lead got the table model and effort at its first message, the user then changes the effort to `low`, and the thread receives the message "Continue"; and a restarted session saved as lead receives the message "Continue"
- **THEN** the plugin sets no model and no effort at either "Continue" message, and the first thread is still at effort `low`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "the lead's model and effort are set once and later changes are left alone"`

### Requirement: A missing lead model does not block the lead

When the table's lead model is unknown or cannot be set, the thread SHALL keep its model, SHALL still become the lead, SHALL still get the table effort unless its effort was picked, and SHALL show one displayed message that names the table's lead model.

#### Scenario: The table's lead model is not available

- **WHEN** a thread in a task worktree with no picked flags and a current effort of `high` receives the plain first message "Fix the sidebar", once with a model registry that does not know `claude-bridge/claude-opus-5-5` and once with a `pi` that refuses to set it
- **THEN** in both cases the thread keeps its model, its saved role is lead and not blocked, it ends at effort `medium`, and it shows one displayed message that names `claude-bridge/claude-opus-5-5`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose table model is not available keeps its model, leads, and says so"`

### Requirement: The New thread composer marks the pickers the user touched

When the user starts a thread from the New thread composer, the system SHALL send `pi-gui-model-picked` set to `true` only when the user picked a model in the composer, and `pi-gui-effort-picked` set to the picked effort only when the user picked an effort in the composer. A value that comes from the app's default settings SHALL NOT be marked.

#### Scenario: Only touched pickers are marked

- **WHEN** the picker flags are built for: no picks; a picked model only; a picked effort of `high` only; a picked model and a picked effort of `low`
- **THEN** the flags are `{}`; `{ "pi-gui-model-picked": true }`; `{ "pi-gui-effort-picked": "high" }`; and `{ "pi-gui-model-picked": true, "pi-gui-effort-picked": "low" }`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/picker-flags.spec.ts --grep "only the pickers the user touched are marked"`
