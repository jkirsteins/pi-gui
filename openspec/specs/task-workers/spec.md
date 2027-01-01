# task-workers Specification

## Purpose

Keeps each task to at most one thread per worker role (designer, implementer, reviewer, PR Babysitter), so work for a role always goes to the thread that already has its context, and the sidebar never shows duplicate workers. A **brief** is a prompt that starts with a role header. A **helper** is a child thread whose prompt has none.

## Requirements

### Requirement: The first thread for a role is created and recorded

In a task worktree, a `create_child_thread` call whose prompt is a valid brief for a worker role the task has no thread for SHALL run unchanged. When it succeeds, the plugin SHALL record the role with the new child's session id and child thread id in the task's worker record.

#### Scenario: First brief for a role

- **WHEN** a task has no thread for a role and `create_child_thread` returns a child for a valid brief of that role
- **THEN** the call is not blocked, its prompt is unchanged, and the role is recorded with the child's ids

#### Scenario: A failed create leaves the role free

- **WHEN** a `create_child_thread` call with a valid brief returns an error and no child thread
- **THEN** nothing is recorded, and a later brief for that role is allowed

### Requirement: A second thread for a role is refused

A `create_child_thread` call whose brief names a worker role the task already has SHALL be blocked, whichever thread of the task makes it, also after helpers were started. The block reason SHALL name the existing thread's session id and tell the caller to use `send_message_to_thread` instead. Roles SHALL be counted independently.

#### Scenario: Second brief for the same role

- **WHEN** a task has a recorded worker for a role and another brief for that role is sent
- **THEN** the call is blocked, and the reason names the recorded session id and `send_message_to_thread`

#### Scenario: Different roles are independent

- **WHEN** a task has a recorded worker and a brief for another role is sent
- **THEN** the call is allowed

#### Scenario: The rule holds across parents

- **WHEN** another thread of the task than the one that created a worker sends a brief for its role
- **THEN** the call is blocked and names the recorded session id

#### Scenario: Parallel calls in one turn

- **WHEN** a second call for a role is checked before the first one returns
- **THEN** the second call is blocked

### Requirement: A bad brief is refused before the child exists

A `create_child_thread` call whose brief header cannot be read, names an unknown role or effort, or raises effort above the role's default without a `Reason:` line SHALL be blocked with the error the child thread would have reported, also after a helper was started. Nothing SHALL be recorded.

#### Scenario: A brief is wrong

- **WHEN** a brief cannot be read, names an unknown role, or raises effort without a reason
- **THEN** the call is blocked with that error and no worker is recorded

### Requirement: A brief for the lead role is refused

A `create_child_thread` call with a brief for the lead role SHALL be blocked: a task's lead is the thread the user started.

#### Scenario: A lead brief

- **WHEN** a brief for the lead role is sent
- **THEN** the call is blocked, and the reason says the task already has its lead

### Requirement: The worker record survives restarts and compaction

The worker record SHALL be kept in the lifecycle's task folder in the task worktree, outside git, and SHALL be read from that file on every check, so it holds after the app restarts or the lead's context is compacted.

#### Scenario: The app restarts

- **WHEN** a worker was recorded before a restart and a brief for its role is sent after it
- **THEN** the call is blocked with the recorded worker

#### Scenario: Git ignores the record

- **WHEN** a worker is recorded
- **THEN** `git status` in the worktree does not list the record

### Requirement: The Task state section lists the workers

The Task state message the plugin gives every task thread SHALL list each recorded worker by role and session id, and SHALL say when there are none yet.

#### Scenario: Workers listed

- **WHEN** a task has recorded workers and a turn starts
- **THEN** the Task state message names each role and session id

#### Scenario: No workers yet

- **WHEN** a task has no recorded workers and a turn starts
- **THEN** the Task state message says there are no worker threads yet

### Requirement: An unreachable worker can be replaced

When `send_message_to_thread` to a recorded worker, by its session id or child thread id, fails with an `Unknown thread` error, the plugin SHALL remove that worker from the record. Any other result SHALL leave the record unchanged.

#### Scenario: Archived worker frees its role

- **WHEN** a message to a recorded worker returns an `Unknown thread` error
- **THEN** the worker is no longer recorded, and a new brief for its role is allowed

#### Scenario: Other results keep the worker

- **WHEN** a message to a recorded worker succeeds or fails with another error, or `Unknown thread` comes back for an id that is no recorded worker
- **THEN** the record is unchanged

### Requirement: A worker keeps its role when it gets more work

A worker thread that already has its role SHALL keep its role, model, effort and title when it gets a later message, also one that starts with another brief header. Only an approved model switch (see `worker-model-switch`) and the raise of an implementer's effort after a failed scenario check may change the model or effort at such a run.

#### Scenario: Second brief to an existing worker

- **WHEN** a worker gets a message that starts with a brief header
- **THEN** its role, model, thinking level and session name do not change

### Requirement: Child threads without a brief are helpers

In a task worktree, a `create_child_thread` call whose prompt does not start with a brief header SHALL NOT be blocked or changed. Every thread of the task except a helper MAY make such calls, any number of times. Such a call SHALL NOT be recorded and SHALL NOT reserve a role.

#### Scenario: A thread starts helpers

- **WHEN** the lead or a worker sends prompts without a brief header
- **THEN** each call runs with its prompt unchanged

#### Scenario: A helper is not recorded

- **WHEN** a helper was started and a brief for a free role follows
- **THEN** no helper is in the record, and the brief is allowed

### Requirement: The task's rules hold only in a task worktree

A `create_child_thread` call outside a task worktree SHALL NOT be blocked or recorded by the task's rules.

#### Scenario: A call outside a task worktree

- **WHEN** a prompt with or without a brief is sent from a folder that is no task worktree
- **THEN** it is not blocked and nothing is recorded

### Requirement: A helper starts no threads

A helper thread in a task worktree SHALL be refused every `create_child_thread` call, with or without a brief. The reason SHALL say that a helper starts no threads. Nothing SHALL be recorded.

#### Scenario: A helper calls create_child_thread

- **WHEN** a helper calls `create_child_thread`
- **THEN** the call is blocked, the reason names the helper rule, and nothing is recorded
