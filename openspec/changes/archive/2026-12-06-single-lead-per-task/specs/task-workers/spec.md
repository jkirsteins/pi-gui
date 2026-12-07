## REMOVED Requirements

### Requirement: Calls that are not worker briefs are not checked

**Reason**: A child thread started without a brief in a task worktree became a lead (TASK-171). In a task, every child thread is a worker and needs a brief.

**Migration**: Replaced by "Only briefed child threads are started in a task" below. Calls outside a task worktree stay unchecked.

## ADDED Requirements

### Requirement: Only briefed child threads are started in a task

In a task worktree, a `create_child_thread` call whose prompt does not start with a brief header SHALL be blocked before the child exists. The reason SHALL tell the caller to start the child with a `Role:` header and name the worker roles, and nothing SHALL be recorded. A `create_child_thread` call outside a task worktree SHALL NOT be blocked or recorded by the task's rules.

#### Scenario: No brief in a task worktree

- **WHEN** the lead calls `create_child_thread` with the prompt "Look into the flaky test" in a task worktree
- **THEN** the call is blocked, the reason contains `Role:` and the words implementer, reviewer and babysitter, and the worker record is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a child thread without a brief is refused in a task worktree"`

#### Scenario: Outside a task worktree

- **WHEN** a `create_child_thread` call has a plain prompt, and another has an implementer brief, in a folder that is not a task worktree, while a task implementer is recorded
- **THEN** neither call is blocked and the record is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a child thread outside a task worktree is not checked"`
