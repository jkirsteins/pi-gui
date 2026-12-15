## MODIFIED Requirements

### Requirement: A lead started by a thread message leads its task

When a thread in a task worktree has no role yet, carries the app flag `pi-gui-workflow-lead` or `pi-gui-started-by`, and starts a run on a `pi-gui.thread-message` message, the lifecycle SHALL assign its role from it as from a typed first message. A thread that is not a child and whose message has no role header SHALL become the task lead. Without either flag, a thread message SHALL give no role.

Why: a lead's brief is a thread message, which raises no input event.

#### Scenario: A thread started by a thread message becomes the lead

- **WHEN** the lifecycle extension runs in a task worktree that has OpenSpec and no task state, the thread has no saved role, no parent and no user message, it carries the flag `pi-gui-workflow-lead` set to a workflow thread's session id, and a run starts on a custom message of type `pi-gui.thread-message` with the text "Work on backlog task TASK-9.1: Parser. It is a subtask of TASK-9."
- **THEN** the system prompt the extension returns for that run contains "# Your role: task lead"
- **AND** the worktree's task state is at stage "discuss"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-thread-message-lead.test.ts "a thread started by a thread message becomes the lead"`

#### Scenario: A thread message does not make a thread without either flag the lead

- **WHEN** the lifecycle extension runs in a task worktree that has OpenSpec and no task state, the thread has no saved role, no parent, no user message, and neither the flag `pi-gui-workflow-lead` nor the flag `pi-gui-started-by`, and a run starts on a custom message of type `pi-gui.thread-message` with the text "FYI: the other thread is done."
- **THEN** the system prompt the extension returns for that run does not contain "# Your role: task lead", and the message it returns, if any, does not contain "role Lead"
- **AND** the worktree has no task state
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-thread-message-lead.test.ts "a thread message does not make a thread without the workflow or start_thread flag the lead"`
