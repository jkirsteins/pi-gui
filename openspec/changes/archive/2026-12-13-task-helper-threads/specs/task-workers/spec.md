## REMOVED Requirements

### Requirement: Only briefed child threads are started in a task

**Reason**: The block stopped every thread in a task from starting a thread for research or a second opinion. A second lead is already prevented: a child thread is never a lead (TASK-171). The child now becomes a read-only helper (TASK-365).

**Migration**: Replaced by "Child threads without a brief are helpers" below. Calls outside a task worktree stay unchecked.

## ADDED Requirements

### Requirement: Child threads without a brief are helpers

In a task worktree, a `create_child_thread` call whose prompt does not start with a brief header SHALL NOT be blocked or changed. Every thread of the task except a helper MAY make such calls, any number of times. Such a call SHALL NOT be recorded in the worker record and SHALL NOT reserve a role. A call outside a task worktree SHALL NOT be blocked or recorded by the task's rules.

#### Scenario: Any thread starts helpers

- **WHEN** in a task worktree the lead calls `create_child_thread` twice with the prompt "Look into the flaky test", and a thread started with an implementer brief calls it once with the same prompt
- **THEN** none of the three calls is blocked, and each call's `prompt` input is still "Look into the flaky test" after the check
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "any thread in a task may start helper threads without a brief"`

#### Scenario: A helper is not recorded

- **WHEN** in a task worktree with no worker record the lead calls `create_child_thread` with the prompt "Look into the flaky test", the call returns child session id `sess-h` and child thread id `thr-h`, and the lead then calls `create_child_thread` with an implementer brief
- **THEN** after the helper call returns, the worker record file does not exist, and the implementer call is not blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a helper thread is not recorded and reserves no role"`

#### Scenario: Outside a task worktree

- **WHEN** a `create_child_thread` call has a plain prompt, and another has an implementer brief, in a folder that is not a task worktree, while a task implementer is recorded
- **THEN** neither call is blocked and the record is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a child thread outside a task worktree is not checked"`

### Requirement: Briefed workers keep their rules next to helpers

Briefed `create_child_thread` calls SHALL keep the rules of the requirements "A bad brief is refused before the child exists" and "A second thread for a role is refused", also after a helper was started in the same task.

#### Scenario: Briefed workers keep their rules

- **WHEN** in a task worktree with a recorded implementer, after the lead has started a helper, the lead calls `create_child_thread` with each of `Role: implementer Task: demo`, `Role: wizard | Task: demo`, `Role: implementer | Effort: high | Task: demo` without a `Reason:` line, `Role: lead | Task: demo`, and `Role: implementer | Effort: medium | Task: demo`
- **THEN** all five calls are blocked; their reasons contain, in order, "Brief header not understood", "Unknown role", "Reason:", "already has its lead", and the recorded implementer's session id; and the worker record still holds only the first implementer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "briefed workers keep their rules when helpers are allowed"`

### Requirement: A helper starts no threads

A helper thread in a task worktree SHALL be refused every `create_child_thread` call, with or without a brief. The reason SHALL say that a helper starts no threads. Nothing SHALL be recorded in the worker record.

#### Scenario: A helper's create calls are refused

- **WHEN** a helper thread in a task worktree calls `create_child_thread` with the prompt "Dig deeper", and again with a reviewer brief
- **THEN** both calls are blocked, both reasons contain "helper", and the worker record file does not exist
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-helpers.test.ts "a helper thread cannot start child threads"`
