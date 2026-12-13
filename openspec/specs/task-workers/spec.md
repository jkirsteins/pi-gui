# task-workers Specification

## Purpose

Keeps each task to at most one thread per worker role (implementer, reviewer, PR Babysitter), so work for a role always goes to the thread that already has its context, and the sidebar never shows duplicate workers.

## Requirements

### Requirement: The first thread for a role is created and recorded

In a task worktree, a `create_child_thread` call whose prompt is a valid brief for a worker role the task has no thread for SHALL run unchanged. When it succeeds, the plugin SHALL record the role with the new child's session id and child thread id in the task's worker record.

#### Scenario: First brief for a role

- **WHEN** the lead of a task with no workers calls `create_child_thread` with a valid implementer brief and the call returns a child thread
- **THEN** the call is not blocked, its prompt is unchanged, and the worker record holds the implementer with that child's session id and child thread id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "the first brief for a role creates the thread and records it"`

#### Scenario: A failed create leaves the role free

- **WHEN** a `create_child_thread` call with a valid implementer brief returns an error and no child thread
- **THEN** no implementer is recorded, and a later implementer brief is allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a failed create leaves the role free"`

### Requirement: A second thread for a role is refused

A `create_child_thread` call whose brief names a worker role the task already has SHALL be blocked, whichever thread of the task makes it. The block reason SHALL name the existing thread's session id and tell the caller to use `send_message_to_thread` instead. Roles SHALL be counted independently.

#### Scenario: Second brief for the same role

- **WHEN** the task has a recorded implementer and the lead calls `create_child_thread` with another implementer brief
- **THEN** the call is blocked, and the reason contains the recorded implementer's session id and `send_message_to_thread`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a second brief for a role the task already has is blocked and names the existing thread"`

#### Scenario: Different roles are independent

- **WHEN** the task has a recorded implementer and the lead calls `create_child_thread` with a reviewer brief and then a babysitter brief
- **THEN** both calls are allowed and the record holds one implementer, one reviewer and one babysitter
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "different roles each get their own thread"`

#### Scenario: The rule holds across parents

- **WHEN** the lead has created the task's implementer and a babysitter thread in the same worktree calls `create_child_thread` with an implementer brief
- **THEN** the babysitter's call is blocked and the reason names the lead's implementer session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a babysitter cannot start a second implementer"`

#### Scenario: Parallel calls in one turn

- **WHEN** one thread makes two `create_child_thread` calls with implementer briefs, and the second call is checked before the first returns
- **THEN** the second call is blocked, and only one implementer is recorded
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "two create calls for one role in one turn create one thread"`

#### Scenario: Replaying the 2026-12-06 sequence

- **WHEN** the lead creates an implementer, then after each of three implementer reports (with scenarios added to the change twice in between) calls `create_child_thread` with another implementer brief
- **THEN** every call after the first is blocked, and exactly one implementer is recorded at the end
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "replaying the Sidebar hierarchy sequence creates one implementer"`

### Requirement: A bad brief is refused before the child exists

A `create_child_thread` call whose brief header cannot be read, names an unknown role or effort, or raises effort above the role's default without a `Reason:` line SHALL be blocked with the same error the child thread would have reported, and nothing SHALL be recorded. A brief for the lead role SHALL be blocked too: a task's lead is the thread the user started.

#### Scenario: Unreadable brief or missing reason

- **WHEN** `create_child_thread` is called with a brief naming an unknown role, again with an implementer brief at effort `high` without a `Reason:` line, and again with a lead brief
- **THEN** all three calls are blocked, the first two reasons contain the brief error, the third says the task already has its lead, and no worker is recorded
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a bad brief is refused before the child thread exists"`

### Requirement: The worker record survives restarts and compaction

The worker record SHALL be kept in the lifecycle's task folder in the task worktree, outside git, and SHALL be read from that file on every check, so it holds after the app restarts or the lead's context is compacted.

#### Scenario: Record read back after a restart

- **WHEN** a thread records an implementer, and a fresh plugin instance (a restarted app) is loaded in the same worktree and calls `create_child_thread` with an implementer brief
- **THEN** the call is blocked with the implementer recorded before the restart
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "the worker record is read back after a restart"`

#### Scenario: Record file round-trips and is kept out of git

- **WHEN** a worker record is written and read back in a task worktree
- **THEN** the same roles and ids are returned, and `git status` in the worktree does not list the file
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/workers.test.ts "the worker record round-trips and stays out of git"`

### Requirement: The Task state section lists the workers

The "Task state" section the plugin adds to every task thread's system prompt SHALL list each recorded worker by role and session id, and SHALL say when there are none yet.

#### Scenario: Workers listed

- **WHEN** a task has a recorded implementer and reviewer and the lead starts a turn
- **THEN** the system prompt's Task state section contains a line per worker naming its role and session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "the Task state section lists the task's workers"`

#### Scenario: No workers yet

- **WHEN** a task has no recorded workers and the lead starts a turn
- **THEN** the Task state section says there are no worker threads yet
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "the Task state section says when there are no workers"`

### Requirement: An unreachable worker can be replaced

When `send_message_to_thread` addressed to a recorded worker (by its session id or child thread id) fails with an `Unknown thread` error, the plugin SHALL remove that worker from the record, so a new thread for the role can be created. Any other result SHALL leave the record unchanged.

#### Scenario: Archived worker frees its role

- **WHEN** the task has a recorded implementer and `send_message_to_thread` to its session id, or to its child thread id, returns an `Unknown thread` error
- **THEN** the implementer is no longer recorded, and a new implementer brief is allowed and recorded
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "an unknown-thread error for a recorded worker frees its role"`

#### Scenario: Other results keep the worker

- **WHEN** `send_message_to_thread` to the recorded implementer succeeds, or fails with a different error, or an `Unknown thread` error comes back for an id that is not a recorded worker
- **THEN** the implementer is still recorded and a new implementer brief is still blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a delivery result that is not an unknown recorded worker keeps the record"`

### Requirement: A worker keeps its role when it gets more work

A worker thread that already has its role SHALL keep its role, model, effort and title when it receives a later message, including one that starts with another brief header.

#### Scenario: Second brief to an existing worker

- **WHEN** an implementer thread receives a second message by `send_message_to_thread` that starts with a brief header
- **THEN** the plugin does not change its model, thinking level or session name, and its role stays implementer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a worker that gets a second brief keeps its role, model and title"`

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
