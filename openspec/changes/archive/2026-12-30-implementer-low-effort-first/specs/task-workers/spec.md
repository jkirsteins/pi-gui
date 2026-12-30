## MODIFIED Requirements

### Requirement: A worker keeps its role when it gets more work

A worker thread that already has its role SHALL keep its role, model, effort and title when it receives a later message, including one that starts with another brief header. Two things may still change at such a run: the model, by a switch the user confirmed, and an implementer's effort, by the raise after a failed scenario check.

#### Scenario: Second brief to an existing worker

- **WHEN** an implementer thread receives a second message by `send_message_to_thread` that starts with a brief header
- **THEN** the plugin does not change its model, thinking level or session name, and its role stays implementer

### Requirement: Briefed workers keep their rules next to helpers

Briefed `create_child_thread` calls SHALL keep the rules of the requirements "A bad brief is refused before the child exists" and "A second thread for a role is refused", also after a helper was started in the same task.

#### Scenario: Briefed workers keep their rules

- **WHEN** in a task worktree with a recorded implementer, after the lead has started a helper, the lead calls `create_child_thread` with each of `Role: implementer Task: demo`, `Role: wizard | Task: demo`, `Role: implementer | Effort: high | Task: demo` without a `Reason:` line, `Role: lead | Task: demo`, and `Role: implementer | Effort: low | Task: demo`
- **THEN** all five calls are blocked; their reasons contain, in order, "Brief header not understood", "Unknown role", "Reason:", "already has its lead", and the recorded implementer's session id; and the worker record still holds only the first implementer
